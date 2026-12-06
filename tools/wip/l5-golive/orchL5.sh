#!/bin/bash
# orchL5.sh (6 December 2026): Level 5's work orders live in order, EN-J1 to EN-J10, each once every check has passed. For each:
#  1. its own checks: the Node plants (every miss caught again on a re-run against the test that closed it, or listed unreachable in
#     stg/pl-unreachable.txt), its drive, its contrast states, its page plants (from the lanes enN1-4, enB);
#  2. a staged tree: its branch merged with Level 4's tickets branch (CP-15's code and the CP-10/CP-12 tests), the campus cards' gateway
#     fix, without tools/wip/campus-golive;
#  3. on that tree: the full unit tests, the full drive in its 34 sections (one at a time, alone), the models;
#  4. once the gateway fix is live: main's CLAUDE.md with the branch's Level 5 notes (l5claude.py), golive.sh, pushed to main and
#     save/level3-sb01, checked against GitHub.
# Stops at the first failure, with the reason in stg/orch.log (BLOCKED EN-Jn). Restart-safe: every step is skipped once its log has EXIT;
# a work order already LIVE in orch.log is skipped. Start with E4_PIN set:  E4_PIN=... nohup setsid bash orchL5.sh > orchL5.out 2>&1 &
source /tmp/claude-0/-home-user/c41d5321-7fd8-5327-b7c4-485ab1f2a414/scratchpad/lane-common.sh
L=$SP/stg/orch.log; d=$SP/l5; mkdir -p $d; U=$SP/stg/pl-unreachable.txt
say() { echo "$(date +%H:%M) $*" >> $L; }
block() { say "BLOCKED EN-J$N: $*"; exit 1; }
br() { [ $1 = 1 ] && echo save/level5 || echo save/level5-en$1; }
crit() { touch $G/want.l5; browser_crit "$@"; local r=$?; rm -f $G/want.l5; return $r; }
waitlog() { until done_log $1; do sleep 60; done; }
names() { grep -h "^MISSED · " "$@" 2>/dev/null | sed 's/^MISSED · //; s/ · [0-9]* failing.*$//' | sort -u; }
PARTS=(HOME-01 HOME-02 HOME-03 HOME-04 HOME-05 HOME-06 HOME-07 HOME-08 HOME-09 HOME-10 HOME-11 HOME-12 HOME-13 HOME-14 HOME-15 tickets-office tickets-business tickets-campus instructor J1 J2 J3 J4 J5 J6 J7 J8 J9 J10 FB office business campus enterprise)
TITLE=([1]="time and logs for the whole network: NTP and syslog from every switch and router to the file server"
  [2]="watching the network: SNMPv3 on every device and a mirrored port captured with tcpdump"
  [3]="a branch office over a leased line" [4]="the repair shop next door to the branch: EIGRP, redistribution and route selection"
  [5]="a second provider and BGP at the edge" [6]="a firewall: inside, outside and a screened subnet" [7]="a site-to-site VPN to the branch"
  [8]="remote access for the field technicians" [9]="the ticket system moves to a cloud VPC, reached by VPN" [10]="the data centre's spine and leaf")

plants_ok() {   # the Node plants: every log complete, every miss caught on the fix run
  local P=() F=$SP/en$N/pl-fix.log
  case $N in
    1) P=($SP/en1/plnode2.log) ;;   # en1/plnode.log (14 caught, all) was cut off before its EXIT line; plnode2 ran the other 23
    2) P=($SP/en2/pl-node.log) ;; 3) P=($SP/en3/pl-node.log) ;;
    4) P=($SP/en4/pl-node-a2.log $SP/en4/pl-node-b2.log); F=$SP/en4/pl-node-c.log ;;   # enN1 re-runs EN-J4's re-aimed plant into pl-node-c
    5) P=($SP/en5/pl-node.log) ;; 6) P=($SP/en6/pl-node-a1.log $SP/en6/pl-node-a2.log $SP/en6/pl-node-a3.log $SP/en6/pl-node-b1.log $SP/en6/pl-node-b2.log) ;;
    7) P=($SP/en7/pl-node-a.log $SP/en7/pl-node-b.log $SP/en7/pl-node-c.log) ;;
    *) P=($SP/en$N/pl-node-a.log $SP/en$N/pl-node-b.log $SP/en$N/pl-node-c.log) ;;
  esac
  for f in "${P[@]}"; do waitlog $f; done
  if [ $N = 1 ] && grep -q "^MISSED" $SP/en1/plnode.log; then block "a Node plant missed in en1/plnode.log"; fi
  local miss=(); while IFS= read -r nm; do [ -n "$nm" ] && ! grep -qF "$nm · unreachable" $U 2>/dev/null && miss+=("$nm"); done < <(names "${P[@]}")
  [ ${#miss[@]} = 0 ] && return 0
  if [ $N = 4 ]; then waitlog $F; else done_log $F || nplants $N $F $SP/en$N/pf "${miss[@]}"; fi
  for nm in "${miss[@]}"; do grep -qF "CAUGHT · $nm ·" $F || block "a Node plant still missed after its fix: $nm ($F)"; done
  say "EN-J$N: ${#miss[@]} Node plant(s) missed at first, each caught on the re-run ($(basename $F))"
}
browser_ok() {
  local e=$SP/en$N
  waitlog $e/b-drive.log; grep -q "^PASS" $e/b-drive.log || block "its drive: $(grep -v '^  ok' $e/b-drive.log | head -3 | tr '\n' ' ' | cut -c1-300)"
  if [ $N != 1 ]; then waitlog $e/b-aaa.log; grep -q "^PASS overall" $e/b-aaa.log || block "its contrast states: $(grep '^FAIL' $e/b-aaa.log | head -2 | tr '\n' ' ' | cut -c1-300)"; fi
  waitlog $e/b-page.log; ! grep -q "^MISSED" $e/b-page.log || block "a page plant missed: $(grep '^MISSED' $e/b-page.log | head -1 | cut -c1-200)"
  grep -q "^CAUGHT" $e/b-page.log || block "its page plants reported nothing caught"
}
stage() {   # the code to go live; its CLAUDE.md is written at go-live, from main as it is then
  local D=$d/st$N; [ -f $d/st$N.ok ] && return 0
  rm -rf $D; mkdir -p $D
  git -C /home/user/e4-l5 fetch -q origin save/level4-tickets "$(br $N)" || block "fetch failed"
  [ "$(git -C /home/user/e4-l5 rev-parse $(br $N))" = "$(git -C /home/user/e4-l5 rev-parse origin/$(br $N))" ] || block "$(br $N) isn't as pushed"
  local T; T=$(git -C /home/user/e4-l5 merge-tree --write-tree --name-only origin/save/level4-tickets origin/$(br $N) | head -1)
  local C; C=$(git -C /home/user/e4-l5 merge-tree --write-tree --name-only origin/save/level4-tickets origin/$(br $N) | sed -n '2,/^$/p' | grep -v '^$' | grep -vx CLAUDE.md)
  [ -z "$C" ] || block "the merge with Level 4's tickets conflicts in: $(echo $C)"
  git -C /home/user/e4-l5 archive $T | tar -x -C $D
  rm -rf $D/tools/wip/campus-golive
  grep -q 'x.gw ? " · gateway' $D/js/tickets/campus.js || python3 $SP/gwfix.py $D > /dev/null || block "the gateway fix didn't apply"
  touch $d/st$N.ok
}
full() {
  local D=$d/st$N
  done_log $d/npm$N.log || node_step bash -c "cd $D && timeout 14000 npm test > $d/npm$N.log 2>&1; echo EXIT \$? >> $d/npm$N.log"
  grep -q "^# fail 0" $d/npm$N.log && grep -q "^EXIT 0" $d/npm$N.log || block "npm test on its staged tree: $(grep -E '^# (pass|fail)' $d/npm$N.log | tr '\n' ' ')"
  mkdir -p $d/dr$N; local n=0
  for part in "${PARTS[@]}"; do local f=$d/dr$N/$part.log
    done_log $f || crit bash -c "cd $D && env CHROME=$CH E4_PIN=$PIN ONLY=$part timeout 5400 node tools/drive.mjs > $f 2>&1; echo EXIT \$? >> $f"
    grep -q "^PASS" $f || block "the full drive's $part section: $(grep -v '^  ok' $f | head -3 | tr '\n' ' ' | cut -c1-300)"
    n=$((n + $(grep "^PASS" $f | sed 's/PASS: \([0-9]*\) checks.*/\1/'))); done
  echo $n > $d/drive$N.total
  done_log $d/mod$N.log || crit bash -c "cd $D && env CHROME=$CH E4_PIN=$PIN timeout 5400 node tools/models.mjs > $d/mod$N.log 2>&1; echo EXIT \$? >> $d/mod$N.log"
  grep -q " 0 failed" $d/mod$N.log || block "the models: $(grep -i fail $d/mod$N.log | head -2 | tr '\n' ' ' | cut -c1-200)"
}
golive() {
  local D=$d/st$N NPM DRV MOD
  NPM=$(grep -E "^# pass" $d/npm$N.log | awk '{print $3}'); DRV=$(cat $d/drive$N.total); MOD=$(grep -o "^[0-9]* checks, 0 failed" $d/mod$N.log | awk '{print $1}')
  until grep -qE "LIVE gateway fix|BLOCKED gateway fix" $L; do sleep 60; done; grep -q "LIVE gateway fix" $L || block "the gateway fix didn't go live"
  git -C /home/user/e4-l5 show origin/$(br $N):CLAUDE.md > $d/br$N.md
  python3 $SP/l5claude.py /home/user/e4-sb01/CLAUDE.md $d/br$N.md $D/CLAUDE.md EN-J$N "unit tests $NPM of $NPM, the full drive $DRV checks, the models $MOD" > /dev/null || block "the live CLAUDE.md couldn't be written"
  ! grep -rqF "${E4_PIN:?}" $D --exclude-dir=node_modules || block "the PIN is in the tree"
  bash /home/user/e4-sbt/tools/wip/golive.sh "$D" "Level 5: EN-J$N, ${TITLE[$N]}

Its own checks (drive, contrast states, Node and page plants) and, on this tree, the full unit tests ($NPM), the full drive ($DRV checks)
and the models ($MOD).

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
Claude-Session: https://claude.ai/code/session_01RJLBXRTXfG6AwMuw7eyynw" > /dev/null || block "golive.sh failed"
  ( cd /home/user/e4-sb01 && diff -rq --exclude=.git --exclude=node_modules "$D" . > /dev/null ) || block "the live worktree isn't the staged tree"
  ( cd /home/user/e4-sb01 && for i in 1 2 3 4; do git push -q origin HEAD:main && git push -q origin HEAD:save/level3-sb01 && break; sleep $((i*2)); done )
  ( cd /home/user/e4-sb01 && git fetch -q origin main && [ "$(git rev-parse HEAD)" = "$(git rev-parse origin/main)" ] ) || block "the push didn't check out"
  say "LIVE EN-J$N: live tree = staged tree, pushed: main at $(git -C /home/user/e4-sb01 rev-parse --short HEAD) (unit tests $NPM, full drive $DRV, models $MOD)"
}

until grep -q "LIVE CP-15" $L; do [ "$(grep -E 'LIVE CP-15|BLOCKED CP-15|orch6 started' $L | tail -1 | grep -c 'BLOCKED CP-15')" = 1 ] && exit 0; sleep 60; done   # the newest CP-15 line decides: blocked (and not started again since) stops it
for N in 1 2 3 4 5 6 7 8 9 10; do
  grep -q "LIVE EN-J$N:" $L && continue
  plants_ok; browser_ok; stage; full; golive
done
say "Level 5's work orders all live; its tickets next"
