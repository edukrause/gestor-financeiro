#!/usr/bin/env bash
set -e
S=/tmp/claude-0/s/959710892727/scratchpad; D=$S/deploy
python3 $S/patch/patch_report.py $S/site/index.js $S/site/index.new.js >/dev/null
cat $S/site/index.new.js $S/picker.js $S/payments.js > $S/app.js; cp $S/app.js $S/chk.mjs; node --check $S/chk.mjs
cat $S/site/index.css $S/period.css $S/picker.css $S/payments.css > $S/s.css
JN=index-$(sha256sum $S/app.js | cut -c1-8).js; CN=index-$(sha256sum $S/s.css | cut -c1-8).css
cp $S/app.js $D/newfiles/app.js.txt; cp $S/s.css $D/newfiles/app.css.txt
sed -e "s#/assets/index-CUzqqPUy.js#/assets/$JN#" -e "s#/assets/index-Bgc2mNey.css#/assets/$CN#" $S/site/index.html > $D/newfiles/index.html.txt
python3 - "$D/newfiles/index.html.txt" "$S/favicon.txt" <<'PY'
import sys
p,f=sys.argv[1:];s=open(p).read();ic=open(f).read().strip()
s=s.replace('<meta name="theme-color"',f'<link rel="icon" type="image/svg+xml" href="{ic}"/>\n    <meta name="theme-color"',1)
open(p,"w").write(s)
PY
sed -i -E "s#'/assets/index-[0-9a-f]{8}\.js'#'/assets/$JN'#; s#'/assets/index-[0-9a-f]{8}\.css'#'/assets/$CN'#" $D/worker/wrapper.js
echo "$JN $CN"
