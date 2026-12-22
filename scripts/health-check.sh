#!/usr/bin/env bash
# Checks a running AgentDrills: the site, its security headers, one Data API read, and that a guest
# can't read private data. Prints PASS / WARN / FAIL with a fix for each line.
#
#   ./scripts/health-check.sh [SITE_URL] [BACKEND_URL]
#
# Defaults: the local stack (http://localhost:3000 and the endpoint in amplify.local.json).
# For a deployed environment pass both URLs and set AMPLIFY_BACKEND_PUBLISHABLE_KEY (the app's
# publishable key, the one the browser uses). A cold backend can take a minute to answer, so each
# request waits up to 90 seconds. Compatible with bash 3.2 and BSD tools (macOS defaults).

cd "$(dirname "$0")/.." || exit 1
fails=0
warns=0
pass() { printf 'PASS  %s\n' "$1"; }
warn() { printf 'WARN  %s\n      fix: %s\n' "$1" "$2"; warns=$((warns + 1)); }
fail() { printf 'FAIL  %s\n      fix: %s\n' "$1" "$2"; fails=$((fails + 1)); }

site=${1:-${SITE_URL:-http://localhost:3000}}
site=${site%/}
backend=${2:-$AMPLIFY_BACKEND_URL}
if [ -z "$backend" ] && [ -f amplify.local.json ]; then
  backend=$(sed -n 's/.*"endpoint"[^"]*"\([^"]*\)".*/\1/p' amplify.local.json | head -n 1)
fi
backend=${backend%/}
key=$AMPLIFY_BACKEND_PUBLISHABLE_KEY
case "$backend" in http://localhost:*|http://127.0.0.1:*) key=${key:-hpk_v1.local} ;; esac

tmp=$(mktemp -d 2>/dev/null || mktemp -d -t health)
trap 'rm -rf "$tmp"' EXIT

# fetch NAME URL [HEADER] -> sets code and secs; body in $tmp/NAME, headers in $tmp/NAME.h
fetch() {
  if [ -n "$3" ]; then
    out=$(curl -s -m 90 -D "$tmp/$1.h" -o "$tmp/$1" -w '%{http_code} %{time_total}' -H "$3" "$2")
  else
    out=$(curl -s -m 90 -D "$tmp/$1.h" -o "$tmp/$1" -w '%{http_code} %{time_total}' "$2")
  fi
  code=${out%% *}
  secs=${out#* }
}

# --- The site
fetch home "$site/"
if [ "$code" = 200 ] && grep -q AgentDrills "$tmp/home"; then
  pass "home page answers ($site/, ${secs}s)"
  if grep -qi '^content-security-policy:' "$tmp/home.h"; then pass "Content-Security-Policy header is set"
  else fail "no Content-Security-Policy header" "check headers() in next.config.ts and redeploy"; fi
  if grep -qi '^x-frame-options:' "$tmp/home.h" || grep -qi 'frame-ancestors' "$tmp/home.h"; then pass "framing is blocked"
  else warn "no X-Frame-Options or frame-ancestors header" "check headers() in next.config.ts"; fi
else
  fail "home page did not answer (HTTP ${code:-none})" "is the site running? Local: aws amplifygen3 local run. Deployed: aws amplifygen3 deployment list"
fi

fetch try "$site/try"
if [ "$code" = 200 ]; then pass "guest drill page answers (/try, ${secs}s)"
else fail "/try did not answer (HTTP ${code:-none})" "check the latest deployment's logs: aws amplifygen3 logs"; fi

# --- The backend
if [ -z "$backend" ]; then
  fail "no backend URL" "pass it as the second argument or set AMPLIFY_BACKEND_URL"
elif [ -z "$key" ]; then
  fail "no publishable key for $backend" "set AMPLIFY_BACKEND_PUBLISHABLE_KEY to the app's publishable key"
else
  fetch tools "$backend/rest/tools?select=slug&limit=1" "apikey: $key"
  if [ "$code" = 200 ] && grep -q '"slug"' "$tmp/tools"; then
    pass "Data API read works (${secs}s)"
    slow=$(printf '%s' "$secs" | awk '{ print ($1 > 10) ? 1 : 0 }')
    [ "$slow" = 1 ] && warn "the backend took ${secs}s: it was probably asleep" "run this again; if it stays slow, check: aws amplifygen3 backend get --env <env>"
  elif [ "$code" = 200 ]; then
    fail "Data API answered with no tools" "seed the catalog: npm run seed"
  elif [ "$code" = 401 ]; then
    fail "Data API refused the key (HTTP 401)" "check AMPLIFY_BACKEND_PUBLISHABLE_KEY matches this backend"
  else
    fail "Data API did not answer (HTTP ${code:-none})" "check the backend: aws amplifygen3 backend get --env <env>"
  fi

  fetch private "$backend/rest/attempts?select=id&limit=1" "apikey: $key"
  if [ "$code" = 200 ] && grep -q '"id"' "$tmp/private"; then
    fail "a guest can read attempts" "row level security is off or too open on public.attempts: check its migration"
  else
    pass "a guest can't read private data (attempts: HTTP $code)"
  fi
fi

echo
if [ "$fails" -gt 0 ]; then echo "$fails FAIL, $warns WARN"; exit 1; fi
echo "All checks passed ($warns WARN)."
