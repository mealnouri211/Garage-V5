#!/usr/bin/env bash
# Runs every HeroWorks test against a local copy of the site.
# Usage:  bash tests/run_all.sh            (from the repo root)
# Needs:  python3, playwright (pip install playwright && playwright install chromium), pypdf, Pillow
set -u
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
PORT="${HW_PORT:-8765}"
mkdir -p /tmp/shots
python3 "$ROOT/tests/make_fixtures.py"
(cd "$ROOT" && python3 -m http.server "$PORT" >/dev/null 2>&1) &
SRV=$!
trap 'kill $SRV 2>/dev/null' EXIT
sleep 1
export HW_BASE="http://localhost:$PORT/"
FAIL=0
for t in pages_smoke receipts admin_schedule catalog_home v5; do
  echo "=== $t ==="
  OUT="$(python3 "$ROOT/tests/$t.py" 2>&1)"
  echo "$OUT" | grep -E "^FAIL |Traceback" || true
  echo "$OUT" | tail -3
  if echo "$OUT" | grep -qE "^FAIL |Traceback"; then FAIL=1; fi
done
if [ $FAIL -eq 0 ]; then echo "ALL TESTS PASSED"; else echo "SOME TESTS FAILED"; exit 1; fi
