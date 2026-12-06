#!/bin/bash
# orchT.sh (6 December 2026): Level 5's tickets live one at a time, smallest first (the owner, 6 December 2026: "One at a time, like Levels
# 3 and 4"), after EN-J10. For ticket K, on a tree staged for it (tools/wip/stage-en.py: the finished tree, save/level5-tickets merged with
# save/level4-tickets, with every ticket after K cut and shared code at its live version until the ticket that needs it):
#  1. its own plants caught, from the tickets lane (enT.sh, ent/*.log: its code is the same in its staged tree); for EN-01 the desk's page
#     plants run again on its own tree, where Level 5 is still being built;
#  2. on the staged tree: the full unit tests, its drive (and the desk's at EN-01 and EN-15), its contrast states (and the levels');
#  3. the full drive in sections where shared code goes live: EN-01 (the desk), EN-13 (the secure client on the desk), EN-15 (show ip
#     interface on a switch, Level 5 complete);
#  4. main's CLAUDE.md with the status line (and at EN-15 the tickets' notes), golive.sh, pushed and checked against GitHub.
# Stops at the first failure (BLOCKED EN-NN in stg/orch.log). Restart-safe. Start with E4_PIN set (nohup setsid).
source /tmp/claude-0/-home-user/c41d5321-7fd8-5327-b7c4-485ab1f2a414/scratchpad/lane-common.sh
L=$SP/stg/orch.log; d=$SP/l5t; mkdir -p $d; E=$SP/ent; W=/home/user/e4-ent
say() { echo "$(date +%H:%M) $*" >> $L; }
block() { say "BLOCKED $T: $*"; exit 1; }
crit() { touch $G/want.l5t; browser_crit "$@"; local r=$?; rm -f $G/want.l5t; return $r; }
waitlog() { until done_log $1; do sleep 60; done; }
PARTS=(HOME-01 HOME-02 HOME-03 HOME-04 HOME-05 HOME-06 HOME-07 HOME-08 HOME-09 HOME-10 HOME-11 HOME-12 HOME-13 HOME-14 HOME-15 tickets-office tickets-business tickets-campus instructor J1 J2 J3 J4 J5 J6 J7 J8 J9 J10 FB office business campus enterprise tickets-enterprise)

full_tree() {   # the finished tree, once
  [ -f $d/full.ok ] && return 0
  rm -rf $d/full; mkdir -p $d/full
  git -C $W fetch -q origin save/level4-tickets save/level5-tickets || block "fetch failed"
  [ "$(git -C $W rev-parse HEAD)" = "$(git -C $W rev-parse origin/save/level5-tickets)" ] || block "save/level5-tickets isn't as pushed"
  local C; C=$(git -C $W merge-tree --write-tree --name-only origin/save/level4-tickets origin/save/level5-tickets | sed -n '2,/^$/p' | grep -v '^$' | grep -vx CLAUDE.md)
  [ -z "$C" ] || block "the merge with Level 4's tickets conflicts in: $(echo $C)"
  git -C $W archive $(git -C $W merge-tree --write-tree origin/save/level4-tickets origin/save/level5-tickets | head -1) | tar -x -C $d/full
  rm -rf $d/full/tools/wip/campus-golive; touch $d/full.ok
}
own_plants() {   # this ticket's plants, every one caught, from the tickets lane's logs
  local logs=($E/pl13fix.log $E/pl-g.log $E/pl-a.log $E/pl-b.log $E/pl-c.log $E/pl-d.log $E/pp-desk.log $E/pp-a.log $E/pp-b.log $E/pp-c.log $E/aaapl.log)
  for f in "${logs[@]}"; do waitlog $f; done
  local n; n=$(grep -h "^\(CAUGHT\|MISSED\) · [a-z]* · $T:" "${logs[@]}" | wc -l); [ "$n" -ge 3 ] || block "only $n of its plants found in the tickets lane's logs"
  local miss; miss=$(grep -h "^MISSED · [a-z]* · $T:" "${logs[@]}" | sed 's/^MISSED · [a-z]* · //; s/ · [0-9]* failing.*$//' | sort -u)
  while IFS= read -r nm; do [ -z "$nm" ] && continue; grep -qF "CAUGHT · node · $nm ·" $E/pl13fix.log || block "a plant missed: $nm"; done <<< "$miss"
}
stage() { [ -f $d/tk$K.ok ] && return 0; rm -rf $d/tk$K; ( cd $W && python3 tools/wip/stage-en.py $K $d/full $d/tk$K > /dev/null ) || block "staging failed"; touch $d/tk$K.ok; }
checks() {
  local D=$d/tk$K
  done_log $d/npm$K.log || node_step bash -c "cd $D && timeout 14000 npm test > $d/npm$K.log 2>&1; echo EXIT \$? >> $d/npm$K.log"
  grep -q "^# fail 0" $d/npm$K.log && grep -q "^EXIT 0" $d/npm$K.log || block "npm test on its staged tree: $(grep -E '^# (pass|fail)' $d/npm$K.log | tr '\n' ' ')"
  done_log $d/dr$K.log || crit bash -c "cd $D && env CHROME=$CH E4_PIN=$PIN ONLY=$T timeout 7000 node tools/drive.mjs > $d/dr$K.log 2>&1; echo EXIT \$? >> $d/dr$K.log"
  grep -q "^PASS" $d/dr$K.log || block "its drive: $(grep -v '^  ok' $d/dr$K.log | head -3 | tr '\n' ' ' | cut -c1-300)"
  if [ $K = 1 ] || [ $K = 15 ]; then
    done_log $d/desk$K.log || crit bash -c "cd $D && env CHROME=$CH E4_PIN=$PIN ONLY=enterprise-desk timeout 7000 node tools/drive.mjs > $d/desk$K.log 2>&1; echo EXIT \$? >> $d/desk$K.log"
    grep -q "^PASS" $d/desk$K.log || block "the desk's drive: $(grep -v '^  ok' $d/desk$K.log | head -3 | tr '\n' ' ' | cut -c1-300)"
  fi
  done_log $d/aaa$K.log || crit bash -c "cd $D && env CHROME=$CH ONLY='enterprise tickets: $T,levels' timeout 7000 node tools/aaa.mjs tools/aaa-states.json > $d/aaa$K.log 2>&1; echo EXIT \$? >> $d/aaa$K.log"
  grep -q "^PASS overall" $d/aaa$K.log || block "contrast: $(grep '^FAIL' $d/aaa$K.log | head -2 | tr '\n' ' ' | cut -c1-300)"
  if [ $K = 1 ]; then   # the desk's page plants on this tree, where Level 5 is still being built (its old wording plant stands in)
    done_log $d/ppdesk1.log || { rm -rf $d/pp1; cp -r $D $d/pp1; crit bash -c "cd $d/pp1 && env CHROME=$CH E4_PIN=$PIN KINDS=page timeout 14000 python3 tools/plants-enterprise-tickets.py \"Rafiki's records for the enterprise\" \"the enterprise ticket card\" \"the enterprise's devices\" \"the map's\" \"the shelves\" \"Level 5\" \"a level 5 ticket\" > $d/ppdesk1.log 2>&1; echo EXIT \$? >> $d/ppdesk1.log"; }
    ! grep -q "^MISSED" $d/ppdesk1.log && grep -q "^CAUGHT" $d/ppdesk1.log || block "the desk's page plants on its tree: $(grep '^MISSED' $d/ppdesk1.log | head -1 | cut -c1-200)"
  fi
  if [ $K = 1 ] || [ $K = 13 ] || [ $K = 15 ]; then
    mkdir -p $d/fd$K; local n=0
    for part in "${PARTS[@]}"; do local f=$d/fd$K/$part.log
      done_log $f || crit bash -c "cd $D && env CHROME=$CH E4_PIN=$PIN ONLY=$part timeout 5400 node tools/drive.mjs > $f 2>&1; echo EXIT \$? >> $f"
      grep -q "^PASS" $f || block "the full drive's $part section: $(grep -v '^  ok' $f | head -3 | tr '\n' ' ' | cut -c1-300)"
      n=$((n + $(grep "^PASS" $f | sed 's/PASS: \([0-9]*\) checks.*/\1/'))); done
    echo $n > $d/fd$K.total
  fi
}
golive() {
  local D=$d/tk$K NPM DR AA FD="" TITLE
  NPM=$(grep -E "^# pass" $d/npm$K.log | awk '{print $3}'); DR=$(grep "^PASS" $d/dr$K.log | sed 's/PASS: \([0-9]*\) checks.*/\1/')
  AA=$(grep "^PASS overall" $d/aaa$K.log | sed 's/PASS overall: \([0-9,]*\) text runs across \([0-9]*\) states.*/\2 states/')
  [ -f $d/fd$K.total ] && FD=", the full drive $(cat $d/fd$K.total) checks"
  TITLE=$(cd $D && node -e "import('./js/tickets/enterprise.js').then((m) => console.log(m.ENTERPRISE_TICKETS.find((t) => t.id === '$T').title))")
  git -C $W show origin/save/level5-tickets:CLAUDE.md > $d/br.md
  python3 $SP/l5claude.py /home/user/e4-sb01/CLAUDE.md $d/br.md $D/CLAUDE.md $T "unit tests $NPM of $NPM, its drive $DR checks, contrast $AA$FD" > /dev/null || block "the live CLAUDE.md couldn't be written"
  ! grep -rqF "${E4_PIN:?}" $D --exclude-dir=node_modules || block "the PIN is in the tree"
  bash /home/user/e4-sbt/tools/wip/golive.sh "$D" "Level 5: $T, $TITLE$([ $K = 15 ] && echo '; Level 5 complete')

Checked on its own tree: unit tests $NPM of $NPM, its drive $DR checks, contrast $AA$FD; its plants caught.

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01RJLBXRTXfG6AwMuw7eyynw" > /dev/null || block "golive.sh failed"
  ( cd /home/user/e4-sb01 && diff -rq --exclude=.git --exclude=node_modules "$D" . > /dev/null ) || block "the live worktree isn't the staged tree"
  ( cd /home/user/e4-sb01 && for i in 1 2 3 4; do git push -q origin HEAD:main && git push -q origin HEAD:save/level3-sb01 && break; sleep $((i*2)); done )
  ( cd /home/user/e4-sb01 && git fetch -q origin main && [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] ) || block "the push didn't check out"
  say "LIVE $T: live tree = staged tree, pushed: main at $(git -C /home/user/e4-sb01 rev-parse --short HEAD) (unit tests $NPM, its drive $DR, contrast $AA$FD)$([ $K = 15 ] && echo '; Level 5 complete')"
}

until grep -q "Level 5's work orders all live" $L; do [ "$(grep -E "LIVE EN-J|BLOCKED EN-J|orchL5 started" $L | tail -1 | grep -c BLOCKED)" = 1 ] && exit 0; sleep 120; done
full_tree
for K in $(seq 1 15); do
  T=$(printf "EN-%02d" $K)
  grep -q "LIVE $T:" $L && continue
  own_plants; stage; checks; golive
done
say "Level 5 complete and live: every level of E4"
