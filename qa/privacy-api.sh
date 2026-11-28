#!/bin/bash
# Consent log endpoint test: valid record is written without IP; wrong method/origin/type/schema are rejected.
# Usage: qa/privacy-api.sh   (builds nothing; serves public/ with php -S on a free port)
set -uo pipefail
cd "$(dirname "$0")/.."
PORT=4361; LOG=$(mktemp -d); O="http://localhost:$PORT"; fail=0
RR_PRIVACY_TEST_ORIGIN="$O" RR_PRIVACY_LOG_DIR="$LOG" php -S 127.0.0.1:$PORT -t public >/dev/null 2>&1 & P=$!; sleep 1
U="$O/api/privacy-choice.php"; H="0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef"
ok='{"action":"analytics","consentVersion":"2026-11-28","textHash":"'$H'"}'
t() { local want=$1; shift; local got; got=$(curl -s -o /dev/null -w '%{http_code}' "$@" "$U"); [ "$got" = "$want" ] && echo "ok   $want $*" | cut -c1-110 || { echo "FAIL want $want got $got $*" | cut -c1-140; fail=1; }; }
t 200 -X POST -H "Origin: $O" -H 'Content-Type: application/json' -d "$ok"
t 405 -X GET -H "Origin: $O"
t 403 -X POST -H 'Origin: https://evil.example' -H 'Content-Type: application/json' -d "$ok"
t 403 -X POST -H 'Content-Type: application/json' -d "$ok"
t 415 -X POST -H "Origin: $O" -H 'Content-Type: text/plain' -d "$ok"
t 400 -X POST -H "Origin: $O" -H 'Content-Type: application/json' -d '{"action":"analytics","consentVersion":"2026-11-28","textHash":"'$H'","email":"a@b.ru"}'
t 400 -X POST -H "Origin: $O" -H 'Content-Type: application/json' -d '{"action":"hack","consentVersion":"2026-11-28","textHash":"'$H'"}'
t 400 -X POST -H "Origin: $O" -H 'Content-Type: application/json' -d 'not json'
t 413 -X POST -H "Origin: $O" -H 'Content-Type: application/json' -d "$(printf '%0600d' 0)"
n=$(cat "$LOG"/*.jsonl 2>/dev/null | wc -l | tr -d ' '); [ "$n" = 1 ] && echo "ok   log has exactly 1 record" || { echo "FAIL log records: $n"; fail=1; }
grep -qE '127\.0\.0\.1|::1|"ip"' "$LOG"/*.jsonl && { echo "FAIL log contains an IP"; fail=1; } || echo "ok   no IP in log"
kill $P; rm -rf "$LOG"; exit $fail
