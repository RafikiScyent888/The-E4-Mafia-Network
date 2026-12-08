#!/bin/bash
# gw.sh (6 December 2026): the campus ticket cards' "gateway undefined" fix, live on its own once CP-15 is live. On fresh copies of the live
# tree: the drive's new card check must FAIL on the live code (CP-01, three campuses) and PASS with the fix; CP-01's contrast states pass
# with the fix; then it goes live (golive.sh into the live worktree, pushed to main and save/level3-sb01, checked against GitHub).
# Restart-safe: a step with EXIT in its log is skipped. Start with E4_PIN set (nohup setsid).
SP=/tmp/claude-0/-home-user/c41d5321-7fd8-5327-b7c4-485ab1f2a414/scratchpad; source $SP/gate.sh
PIN=${E4_PIN:?set E4_PIN first}; CH=/opt/pw-browsers/chromium; d=$SP/gw; mkdir -p $d; L=$SP/stg/orch.log
say() { echo "$(date +%H:%M) $*" >> $L; }
done_log() { grep -q "^EXIT" $1 2>/dev/null; }
until grep -qE "LIVE CP-15|BLOCKED CP-15" $L; do sleep 60; done
grep -q "LIVE CP-15" $L || exit 0
grep -q "LIVE gateway fix" $L && exit 0
mk() { [ -d $1 ] && return 0; mkdir -p $1 && git -C /home/user/e4-sb01 archive HEAD | tar -x -C $1; }   # the live tree (main, as CP-15 left it)
mk $d/old && { grep -q "nothing on the ticket card" $d/old/tools/drive.mjs || python3 $SP/gwfix.py $d/old check-only; }
mk $d/new && { grep -q "nothing on the ticket card" $d/new/tools/drive.mjs || python3 $SP/gwfix.py $d/new; }
# the unit test that goes with the fix: it must fail on the live code and the campus tickets' tests must all pass with the fix
done_log $d/old-unit.log || node_step bash -c "cd $d/old && timeout 3000 node --test --test-name-pattern='records on the card' tests/campus-tickets.test.js > $d/old-unit.log 2>&1; echo EXIT \$? >> $d/old-unit.log"
grep -q "^# fail [1-9]" $d/old-unit.log || { say "BLOCKED gateway fix: the new unit test didn't fail on the live code"; exit 1; }
done_log $d/new-unit.log || node_step bash -c "cd $d/new && timeout 7000 node --test tests/campus-tickets.test.js > $d/new-unit.log 2>&1; echo EXIT \$? >> $d/new-unit.log"
grep -q "^# fail 0" $d/new-unit.log && grep -q "^EXIT 0" $d/new-unit.log || { say "BLOCKED gateway fix: the campus tickets' unit tests with the fix: $(grep -E '^# (pass|fail)' $d/new-unit.log | tr '\n' ' ')"; exit 1; }
touch $G/want.gw; trap 'rm -f $G/want.gw' EXIT
done_log $d/old-drive.log || browser_crit bash -c "cd $d/old && env CHROME=$CH E4_PIN=$PIN ONLY=CP-01 timeout 5400 node tools/drive.mjs > $d/old-drive.log 2>&1; echo EXIT \$? >> $d/old-drive.log"
grep -q "reads undefined" $d/old-drive.log && grep -q "gateway undefined" $d/old-drive.log || { say "BLOCKED gateway fix: the card check didn't fail on the live code ($(grep -v '^  ok' $d/old-drive.log | head -2 | tr '\n' ' ' | cut -c1-200))"; exit 1; }
done_log $d/new-drive.log || browser_crit bash -c "cd $d/new && env CHROME=$CH E4_PIN=$PIN ONLY=CP-01 timeout 5400 node tools/drive.mjs > $d/new-drive.log 2>&1; echo EXIT \$? >> $d/new-drive.log"
grep -q "^PASS" $d/new-drive.log || { say "BLOCKED gateway fix: the CP-01 drive with the fix: $(grep -v '^  ok' $d/new-drive.log | head -3 | tr '\n' ' ' | cut -c1-300)"; exit 1; }
done_log $d/new-aaa.log || browser_crit bash -c "cd $d/new && env CHROME=$CH ONLY='campus tickets: CP-01' timeout 5400 node tools/aaa.mjs tools/aaa-states.json > $d/new-aaa.log 2>&1; echo EXIT \$? >> $d/new-aaa.log"
grep -q "^PASS overall" $d/new-aaa.log || { say "BLOCKED gateway fix: contrast: $(grep '^FAIL' $d/new-aaa.log | head -2 | tr '\n' ' ' | cut -c1-300)"; exit 1; }
rm -f $G/want.gw
DR=$(grep "^PASS" $d/new-drive.log | sed 's/PASS: \([0-9,]*\) checks.*/\1/'); AA=$(grep "^PASS overall" $d/new-aaa.log | sed 's/PASS overall: \([0-9,]*\) text runs across \([0-9]*\) states.*/\2 states, \1 text runs/')
python3 - "$d/new/CLAUDE.md" "$DR" "$AA" <<'PY'
import sys
f, dr, aa = sys.argv[1:4]; s = open(f).read()
a = "- **Next, in the owner's order:** Level 5 (Enterprise)."
assert s.count(a) == 1
s = s.replace(a, "- **The campus ticket cards' backup VLAN row** said \"gateway undefined\" (the backup VLAN isn't routed, so it has no gateway): it now gives a gateway only where there is one (`js/tickets/campus.js`), and the drive checks that nothing on any ticket card or its records reads undefined, shown to fail on the code before the fix. Live 6 December 2026, on its own. Checks: the campus tickets' unit tests (the new one shown to fail first); the CP-01 drive " + dr + " checks on three campuses; contrast " + aa + ".\n" + a)
open(f, "w").write(s)
PY
grep -rlF "${E4_PIN:?}" "$d/new" --exclude-dir=node_modules && { say "BLOCKED gateway fix: PIN found in the tree"; exit 1; }
bash /home/user/e4-sbt/tools/wip/golive.sh "$d/new" "Campus ticket cards: the backup VLAN's row no longer says gateway undefined

The backup VLAN isn't routed, so it has no gateway: the row gives one only where there is one. A unit test and the drive now check that
nothing on any ticket card or its records reads undefined (both shown to fail on the code before this fix).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01RJLBXRTXfG6AwMuw7eyynw" > /dev/null
cd /home/user/e4-sb01
diff -rq --exclude=.git --exclude=node_modules "$d/new" . > /dev/null || { say "BLOCKED gateway fix: the live worktree isn't the checked tree"; exit 1; }
for i in 1 2 3 4; do git push -q origin HEAD:main && git push -q origin HEAD:save/level3-sb01 && break; sleep $((i*2)); done
git fetch -q origin main; [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] && say "LIVE gateway fix: live tree = checked tree, pushed: main at $(git rev-parse --short HEAD) (drive $DR, contrast $AA)" || say "BLOCKED gateway fix: the push didn't check out"
