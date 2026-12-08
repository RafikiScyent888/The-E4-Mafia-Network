#!/bin/bash
# Level 5 tickets lane (6 December 2026): EN-01 to EN-15 and Level 5 complete, on fresh copies of save/level5-tickets' committed HEAD
# (/home/user/e4-ent). Node checks first (they wait at the gate while CP-15's checks run), then the browser checks once the work orders'
# lanes are through (enN4 done), then the full unit tests. Restart-safe: a check with EXIT in its log is skipped. Start with E4_PIN set:
#   E4_PIN=... nohup setsid bash enT.sh > enT.out 2>&1 < /dev/null &
source /tmp/claude-0/-home-user/c41d5321-7fd8-5327-b7c4-485ab1f2a414/scratchpad/lane-common.sh
d=$SP/ent; mkdir -p $d; W=/home/user/e4-ent
ntest() { local log=$1 pat=$2 file=$3; done_log $log && return 0; fresh $d/nt $W; node_step bash -c "cd $d/nt && SEEDS=\${SEEDS:-} timeout 14000 node --test --test-name-pattern='$pat' $file > $log 2>&1; echo EXIT \$? >> $log"; }
nplant() { local log=$1; shift; done_log $log && return 0; fresh $d/pn $W; node_step bash -c 'cd "$0" && KINDS=node SEEDS=3 timeout 14000 python3 tools/plants-enterprise-tickets.py "$@" > "'$log'" 2>&1; echo "EXIT $?" >> "'$log'"' $d/pn "$@"; }
bstep() { local log=$1; shift; done_log $log && return 0; fresh $d/bt $W; browser_low bash -c "cd $d/bt && $* > $log 2>&1; echo EXIT \$? >> $log"; }
pplant() { local log=$1; shift; done_log $log && return 0; fresh $d/pp $W; browser_low bash -c 'cd "$0" && env CHROME='$CH' E4_PIN='$PIN' KINDS=page timeout 14000 python3 tools/plants-enterprise-tickets.py "$@" > "'$log'" 2>&1; echo "EXIT $?" >> "'$log'"' $d/pp "$@"; }

# unit tests on the final tree: EN-07 to EN-09 again (an earlier run had EN-07 failing, before later fixes), EN-10 to EN-15, the levels,
# and EN-J8 to EN-J10's work orders on the merged tree (their run was cut off by the 5 December restart)
ntest $d/t0709.log "EN-0[789]" tests/enterprise-tickets.test.js
ntest $d/t1015.log "EN-1[0-5]" tests/enterprise-tickets.test.js
ntest $d/tlev.log "." tests/levels.test.js
ntest $d/tj810.log "EN-J(8|9|10)" tests/enterprise-jobs.test.js
# the Node plants, in groups (each its own log): the two EN-13 gaps closed on 6 December first, then every ticket's
nplant $d/pl13fix.log "EN-13: a firewall not as the records have it counts" "EN-13: a ping from an HQ desk proves it" "EN-14: the web front answering proves it"
nplant $d/pl-g.log "the kept enterprise" "the records leave out the firewall" "the records give core switch 2" "the records give the edge router"
nplant $d/pl-a.log "EN-01" "EN-02" "EN-03" "EN-04"
nplant $d/pl-b.log "EN-05" "EN-06" "EN-07" "EN-08"
nplant $d/pl-c.log "EN-09" "EN-10" "EN-11" "EN-12"
nplant $d/pl-d.log "EN-13" "EN-14" "EN-15"
echo "$(date +%H:%M) enT Node checks done" >> $SP/stg/chain.log
# the browser checks, after the work orders' (they go live first, in order)
until grep -q "enN4 done" $SP/stg/chain.log 2>/dev/null; do sleep 60; done
bstep $d/b-drive.log "env CHROME=$CH E4_PIN=$PIN ONLY=tickets-enterprise timeout 14000 node tools/drive.mjs"
bstep $d/b-desk.log "env CHROME=$CH E4_PIN=$PIN ONLY=enterprise-desk timeout 7000 node tools/drive.mjs"
bstep $d/b-aaa.log "env CHROME=$CH ONLY='enterprise tickets,levels' timeout 14000 node tools/aaa.mjs tools/aaa-states.json"
pplant $d/pp-desk.log "Rafiki's records for the enterprise" "the enterprise ticket card" "the enterprise's devices" "the map's" "the shelves" "Level 5" "a level 5 ticket" "the last level's"
pplant $d/pp-a.log "EN-01" "EN-02" "EN-03" "EN-04" "EN-05"
pplant $d/pp-b.log "EN-06" "EN-07" "EN-08" "EN-09" "EN-10"
pplant $d/pp-c.log "EN-11" "EN-12" "EN-13" "EN-14" "EN-15"
done_log $d/aaapl.log || { fresh $d/pa $W; browser_low bash -c "cd $d/pa && env CHROME=$CH E4_PIN=$PIN KINDS=aaa timeout 7000 python3 tools/plants-enterprise-tickets.py > $d/aaapl.log 2>&1; echo EXIT \$? >> $d/aaapl.log"; }
# the full unit tests last (it changes shared code: engine.js, cmd.js, fwcli.js, swcli.js)
done_log $d/npm.log || { fresh $d/npm $W; node_step bash -c "cd $d/npm && timeout 14000 npm test > $d/npm.log 2>&1; echo EXIT \$? >> $d/npm.log"; }
echo "$(date +%H:%M) enT done" >> $SP/stg/chain.log
