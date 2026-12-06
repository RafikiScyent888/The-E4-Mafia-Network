#!/bin/bash
# 2 December 2026, evening: CP-15's full drive in its 33 sections, alone, one at a time, each into a log of its own and skipped once that log
# is complete, so a container restart loses one section at most (the whole drive takes about two and a half hours alone, and twice on 2
# December the container went down before it finished). When every section has run, their verdicts make cp15-full.log, as orch reads it.
SP=/tmp/claude-0/-home-user/c41d5321-7fd8-5327-b7c4-485ab1f2a414/scratchpad/stg; source $SP/../gate.sh
PARTS=(HOME-01 HOME-02 HOME-03 HOME-04 HOME-05 HOME-06 HOME-07 HOME-08 HOME-09 HOME-10 HOME-11 HOME-12 HOME-13 HOME-14 HOME-15 tickets-office tickets-business tickets-campus instructor J1 J2 J3 J4 J5 J6 J7 J8 J9 J10 FB office business campus)
mkdir -p $SP/cp15-parts; touch $G/want.cp15
for part in "${PARTS[@]}"; do
  L=$SP/cp15-parts/$part.log; grep -q "^EXIT" $L 2>/dev/null && continue
  browser_crit bash -c "cd $SP/cp15 && env CHROME=/opt/pw-browsers/chromium E4_PIN=\${E4_PIN:?} ONLY=$part timeout 5400 node tools/drive.mjs > $L 2>&1; echo \"EXIT \$?\" >> $L"
done
n=0; bad=""
for part in "${PARTS[@]}"; do L=$SP/cp15-parts/$part.log
  if grep -q "^PASS" $L; then n=$((n + $(grep "^PASS" $L | sed 's/PASS: \([0-9]*\) checks.*/\1/'))); else bad="$bad $part"; fi; done
if [ -z "$bad" ]; then printf 'PASS: %s checks, in %s sections run one at a time (every built ticket and work order through the page)\nEXIT 0\n' "$n" "${#PARTS[@]}" > $SP/cp15-full.log
else { echo "FAIL in:$bad"; for part in $bad; do grep -v "^  ok" $SP/cp15-parts/$part.log | head -5; done; echo "EXIT 1"; } > $SP/cp15-full.log; fi
echo "$(date +%H:%M) cp15 full drive done in parts: $(head -1 $SP/cp15-full.log | cut -c1-80)" >> $SP/chain.log
