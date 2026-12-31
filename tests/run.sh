#!/bin/sh
set -eu
cd "$(dirname "$0")/.."
mkdir -p dist
node cli.mjs --current >dist/example.json
node cli.mjs dist/example.json >dist/report.json
node cli.mjs --csv dist/example.json >dist/options.csv
node cli.mjs --verify dist/report.json
node cli.mjs --summary <dist/example.json |cmp - evidence/study.json
node cli.mjs |cmp - evidence/demo.json
python3 -B tests/source.py |cmp - evidence/source.json
node -e "const r=require('./dist/report.json');r.options[0].path[1][2]+=0.01;r.best=r.options[0];console.log(JSON.stringify(r))" >dist/broken.json
if node cli.mjs --verify dist/broken.json >dist/failure.log 2>&1;then exit 1;fi
grep -Fx 'Report differs from replay' dist/failure.log
node tests/core.mjs >dist/core.json
python3 -B tests/oracle.py >dist/oracle.json
cat dist/core.json dist/oracle.json
if [ "${BENCH:-0}" = 1 ];then
  node tests/bench.mjs >dist/bench.json
  cat dist/baseline.json dist/bench.json
fi
if [ "${BROWSER:-0}" = 1 ];then
  node tests/browser.mjs >dist/browser.txt
  cat dist/browser.txt
fi
