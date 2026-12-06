# shared by the Level 5 lanes (2 December 2026): a fresh copy of a worktree's committed HEAD for each check, a check skipped once its log
# has an EXIT line (so a lane can be started again after a restart and carries on), every long check through the gate
SP=/tmp/claude-0/-home-user/c41d5321-7fd8-5327-b7c4-485ab1f2a414/scratchpad; source $SP/gate.sh
PIN=${E4_PIN:?set E4_PIN first}; CH=/opt/pw-browsers/chromium
fresh() { rm -rf $1 && mkdir -p $1 && git -C $2 archive HEAD | tar -x -C $1; }
done_log() { grep -q "^EXIT" $1 2>/dev/null; }
wt() { [ "$1" = 1 ] && echo /home/user/e4-l5 || echo /home/user/e4-en$1; }
# a Node plant run for work order n, names as given, into log
nplants() { local n=$1 log=$2 dir=$3; shift 3; done_log $log && return 0; fresh $dir $(wt $n); node_step bash -c 'cd "$0" && NAMEPAT="EN-J'$n'" SEEDS=1 timeout 14000 python3 tools/plants-enterprise-node.py "$@" > "'$log'" 2>&1; echo "EXIT $?" >> "'$log'"' $dir "$@"; }
# the browser checks for work order n: its drive, its contrast states, its page plants
bchecks() {
  local n=$1 d=$SP/en$1
  done_log $d/b-drive.log || { fresh $d/bt $(wt $n); browser_low bash -c "cd $d/bt && env CHROME=$CH E4_PIN=$PIN ONLY=enterprise JOB=EN-J$n timeout 7000 node tools/drive.mjs > $d/b-drive.log 2>&1; echo EXIT \$? >> $d/b-drive.log"; }
  [ "$n" = 1 ] || done_log $d/b-aaa.log || { fresh $d/bt $(wt $n); browser_low bash -c "cd $d/bt && env CHROME=$CH ONLY='enterprise: EN-J$n' timeout 7000 node tools/aaa.mjs tools/aaa-states.json > $d/b-aaa.log 2>&1; echo EXIT \$? >> $d/b-aaa.log"; }
  done_log $d/b-page.log || { fresh $d/bp $(wt $n); browser_low bash -c "cd $d/bp && env CHROME=$CH E4_PIN=$PIN timeout 14000 python3 tools/plants-enterprise-page.py EN-J$n > $d/b-page.log 2>&1; echo EXIT \$? >> $d/b-page.log"; }
}
