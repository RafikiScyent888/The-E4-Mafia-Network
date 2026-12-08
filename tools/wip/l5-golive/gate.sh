# 2 December 2026, after the container came back: one lock for every long check, so no two browser checks ever run together and the
# critical ones (CP-15's) run alone. node_step: a CPU-only check (plants, unit tests), in either of two slots. browser_low: a Level 5
# browser check, one at a time, in slot 2 (so at most one CPU check beside it). browser_crit: alone on the machine. A want token
# (gate/want.*) stops new steps starting while a critical one waits or runs.
G=/tmp/claude-0/-home-user/c41d5321-7fd8-5327-b7c4-485ab1f2a414/scratchpad/gate
want() { ls $G/want.* >/dev/null 2>&1; }
node_step() { local r; while :; do if ! want; then for s in 1 2; do flock -n -E 197 $G/slot$s flock -s -n -E 198 $G/x.lock "$@"; r=$?; [ $r -ne 197 ] && [ $r -ne 198 ] && return $r; done; fi; sleep 30; done; }
browser_low() { local r; while :; do if ! want; then flock -n -E 197 $G/browser flock -n -E 197 $G/slot2 flock -s -n -E 198 $G/x.lock "$@"; r=$?; [ $r -ne 197 ] && [ $r -ne 198 ] && return $r; fi; sleep 30; done; }
browser_crit() { flock -x $G/x.lock flock $G/browser "$@"; }
