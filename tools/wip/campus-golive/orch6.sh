#!/bin/bash
# orch6 (2 December 2026, after the container came back at 21:38): CP-14 is live; CP-15 only, every step skipped once its log is complete (restart-safe),
# its full drive from chain2f.sh (in parts), its page plants one log each.
# orch5 (2 December 2026, after the container came back at 17:27): CP-14, then CP-15. A plant listed in pl-unreachable.txt (with the reason no interface path can reach it) is not a block; orch.log says so when it is used.
# takes CP-09 to CP-14 live in order, each once its own tests and its Node plants pass (its drive, contrast states and page plants
# passed already), then CP-15 with Level 4 complete once its full checks pass. Stops at the first failure and says why.
SP=/tmp/claude-0/-home-user/c41d5321-7fd8-5327-b7c4-485ab1f2a414/scratchpad/stg; L=$SP/orch.log; source $SP/../gate.sh
trap 'rm -f $G/want.cp15' EXIT   # orch4: CP-15's checks hold every other long check off until they're through
say() { echo "$(date +%H:%M) $*" >> $L; }
declare -A C=([09]=1b3ecf6 [10]=535f210 [11]=9a36227 [12]=5fbeca5 [13]=c3d4fb5 [14]=0843816)
declare -A K=([09]=4 [10]=4 [11]=2 [12]=4 [13]=3 [14]=2)   # CP-14: two Node plants (its third, the records, is a page plant: passed with the page plants)
# orch4 (2 December 2026): CP-12 went live 1 December, so it starts at CP-13; CP-14 waits for all three of its plants (EXIT from chain1e);
# CP-15's models, contrast states and page plants run through the gate, alone. orch3 (30 November 2026): CP-10 and CP-11 are live (26 November), so it starts at CP-12. orch2 (24 November 2026): restarted at CP-10 after its missed plant was closed. A plant missed in pl-node-c.log counts as caught once
# pl-fix.log has it CAUGHT (re-run on the patched tree); a ticket's own tests come from cpNN-own3.log where one exists (the patched tree)
missed() { grep "MISSED · node · CP-$1:" $SP/pl-node-c.log | sed 's/^MISSED · node · //; s/ · [0-9]* failing.*$//' | while IFS= read -r nm; do grep -qF "CAUGHT · node · $nm ·" $SP/pl-fix.log 2>/dev/null || grep -qF "$nm · unreachable" $SP/pl-unreachable.txt 2>/dev/null || echo "$nm"; done; }
unreach() { grep "MISSED · node · CP-$1:" $SP/pl-node-c.log | sed 's/^MISSED · node · //; s/ · [0-9]* failing.*$//' | while IFS= read -r nm; do grep -qF "$nm · unreachable" $SP/pl-unreachable.txt 2>/dev/null && echo "$nm"; done; }
caught() { echo $(( $(grep -c "CAUGHT · node · CP-$1:" $SP/pl-node-c.log) + $(grep "MISSED · node · CP-$1:" $SP/pl-node-c.log | wc -l) - $(missed $1 | grep -c .) )); }
for n in; do
  OWN=$SP/cp$n-own2.log; [ -f $SP/cp$n-own3.log ] && OWN=$SP/cp$n-own3.log
  until grep -q "^EXIT" $OWN 2>/dev/null && { [ "$(grep -c "· CP-$n:" $SP/pl-node-c.log)" -ge ${K[$n]} ] || grep -q "^EXIT" $SP/pl-node-c.log; }; do sleep 20; OWN=$SP/cp$n-own2.log; [ -f $SP/cp$n-own3.log ] && OWN=$SP/cp$n-own3.log; done
  if ! grep -q "^# fail 0" $OWN || ! grep -q "^EXIT 0" $OWN; then say "BLOCKED CP-$n: its own tests failed ($OWN)"; exit 1; fi
  if [ -n "$(missed $n)" ]; then say "BLOCKED CP-$n: a Node plant missed: $(missed $n | head -1 | cut -c1-120)"; exit 1; fi
  if [ "$(caught $n)" -lt ${K[$n]} ]; then say "BLOCKED CP-$n: only $(caught $n) of ${K[$n]} Node plants caught"; exit 1; fi
  [ -n "$(unreach $n)" ] && say "CP-$n: a Node plant judged unreachable, not a block (pl-unreachable.txt): $(unreach $n | head -1)"
  out=$(bash $SP/golive-cp.sh $n ${C[$n]} 2>&1 | tail -2 | tr '\n' ' ')
  echo "$out" | grep -q "pushed: main at" || { say "BLOCKED CP-$n: the push didn't check out: $out"; exit 1; }
  say "LIVE CP-$n: $out"
done
# CP-15: the full unit tests, the full drive, then the models and contrast states alone, then its page plants; its Node plants
until grep -q "^EXIT" $SP/cp15-npm.log; do sleep 30; done
grep -q "^# fail 0" $SP/cp15-npm.log && grep -q "^EXIT 0" $SP/cp15-npm.log || { say "BLOCKED CP-15: npm test: $(grep -E '^# (pass|fail)' $SP/cp15-npm.log | tr '\n' ' ')"; exit 1; }
NPM=$(grep -E "^# pass" $SP/cp15-npm.log | awk '{print $3}')
until grep -q "^EXIT" $SP/cp15-full.log; do sleep 30; done
grep -q "^PASS" $SP/cp15-full.log || { say "BLOCKED CP-15: the full drive: $(grep -v '^  ok' $SP/cp15-full.log | head -5 | tr '\n' ' ' | cut -c1-400)"; exit 1; }
FULL=$(grep "^PASS" $SP/cp15-full.log | sed 's/PASS: \([0-9,]*\) checks.*/\1/')
grep -q "CP-15: npm $NPM, full drive $FULL" $L || say "CP-15: npm $NPM, full drive $FULL; models and contrast next"
grep -q "^EXIT" $SP/cp15-models.log 2>/dev/null || browser_crit bash -c "cd $SP/cp15 && env CHROME=/opt/pw-browsers/chromium E4_PIN=$E4_PIN timeout 5400 node tools/models.mjs > $SP/cp15-models.log 2>&1; echo EXIT \$? >> $SP/cp15-models.log"
grep -q " 0 failed" $SP/cp15-models.log || { say "BLOCKED CP-15: models: $(grep -i 'fail' $SP/cp15-models.log | head -3 | tr '\n' ' ' | cut -c1-300)"; exit 1; }
MOD=$(grep -o "^[0-9]* checks, 0 failed" $SP/cp15-models.log | awk '{print $1}')
grep -q "^EXIT" $SP/cp15-aaa.log 2>/dev/null || browser_crit bash -c "cd $SP/cp15 && env CHROME=/opt/pw-browsers/chromium ONLY='campus tickets: CP-15,levels' timeout 7000 node tools/aaa.mjs tools/aaa-states.json > $SP/cp15-aaa.log 2>&1; echo EXIT \$? >> $SP/cp15-aaa.log"
grep -q "^PASS overall" $SP/cp15-aaa.log || { say "BLOCKED CP-15: contrast: $(grep '^FAIL' $SP/cp15-aaa.log | head -3 | tr '\n' ' ' | cut -c1-300)"; exit 1; }
AAA=$(grep "^PASS overall" $SP/cp15-aaa.log | sed 's/PASS overall: \([0-9,]*\) text runs across \([0-9]*\) states.*/\2 states, \1 text runs/')
PGN=("Level 4 waits for a 26th piece" "Level 4's old wording put back" "CP-15: left off the desk" "CP-15: the switch on the bench has no way" "CP-15: the switch on the bench left off the floor plan" "CP-15: show interfaces status err-disabled")
mkdir -p $SP/pl15-parts; i=0
for nm in "${PGN[@]}"; do i=$((i+1)); PL=$SP/pl15-parts/$i.log; grep -q "^EXIT" $PL 2>/dev/null && continue
  rm -rf $SP/pl15c && cp -r $SP/pl15 $SP/pl15c   # a fresh copy each time: a plant run cut off by a restart can leave its defect in place
  browser_crit bash -c "cd $SP/pl15c && env CHROME=/opt/pw-browsers/chromium E4_PIN=$E4_PIN KINDS=page timeout 5400 python3 tools/plants-campus-tickets.py \"$nm\" > $PL 2>&1; echo EXIT \$? >> $PL"; done
cat $SP/pl15-parts/*.log > $SP/pl15-page.log
grep -q "MISSED" $SP/pl15-page.log && { say "BLOCKED CP-15: a page plant missed: $(grep MISSED $SP/pl15-page.log | head -1 | cut -c1-150)"; exit 1; }
PG=$(grep -c "^CAUGHT" $SP/pl15-page.log); [ "$PG" -ge 6 ] || { say "BLOCKED CP-15: only $PG of 6 page plants reported caught"; exit 1; }
until grep -q "^EXIT" $SP/pl15-node.log; do sleep 30; done
grep -q "MISSED" $SP/pl15-node.log && { say "BLOCKED CP-15: a Node plant missed: $(grep MISSED $SP/pl15-node.log | head -1 | cut -c1-150)"; exit 1; }
ND=$(grep -c "CAUGHT" $SP/pl15-node.log)
RES="\`npm test\` $NPM of $NPM; the CP-15 drive 99 checks; the full drive $FULL checks; the models $MOD (with a CP-15 case: the desk switch's plugs and lights, the customer's switch's and the 2F access switch's); $AAA (the CP-15 and levels states); plants: Node $ND, page $PG, all caught."
out=$(bash $SP/golive-cp15.sh "$RES" 2>&1 | tail -2 | tr '\n' ' ')
echo "$out" | grep -q "pushed: main at" || { say "BLOCKED CP-15: the push didn't check out: $out"; exit 1; }
say "LIVE CP-15 and Level 4 complete: $out"
say "RESULTS $RES"
