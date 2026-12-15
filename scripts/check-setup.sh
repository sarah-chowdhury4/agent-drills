#!/usr/bin/env bash
# Checks this machine and repo can build, run and deploy AgentDrills.
# Prints PASS / WARN / FAIL with a fix for each line. Run from anywhere: ./scripts/check-setup.sh
# Compatible with bash 3.2 and BSD tools (macOS defaults).

cd "$(dirname "$0")/.." || exit 1
fails=0
warns=0

pass() { printf 'PASS  %s\n' "$1"; }
warn() { printf 'WARN  %s\n      fix: %s\n' "$1" "$2"; warns=$((warns + 1)); }
fail() { printf 'FAIL  %s\n      fix: %s\n' "$1" "$2"; fails=$((fails + 1)); }

# version_at_least HAVE NEED  (dotted numbers, e.g. 2.43.7 2.43.0)
version_at_least() {
  printf '%s\n%s\n' "$2" "$1" | sort -t. -k1,1n -k2,2n -k3,3n | head -n 1 | grep -qx "$2"
}

# --- Tools
if command -v node >/dev/null 2>&1; then
  v=$(node -v | sed 's/^v//')
  if version_at_least "$v" 22.12.0; then pass "Node.js $v"
  else fail "Node.js $v is older than 22.12" "install Node.js 22.12 or later from https://nodejs.org/"; fi
else
  fail "Node.js not found" "install Node.js 22.12 or later from https://nodejs.org/"
fi

if command -v npm >/dev/null 2>&1; then
  v=$(npm -v)
  if version_at_least "$v" 10.0.0; then pass "npm $v"
  else fail "npm $v is older than 10" "run: npm install -g npm@10"; fi
else
  fail "npm not found" "npm comes with Node.js; reinstall Node.js"
fi

have_aws=0
if command -v aws >/dev/null 2>&1; then
  v=$(aws --version 2>&1 | sed -n 's#^aws-cli/\([0-9.]*\).*#\1#p')
  if [ -n "$v" ] && version_at_least "$v" 2.43.0; then pass "AWS CLI $v"; have_aws=1
  else fail "AWS CLI ${v:-unknown} is older than 2.43.0" "update: https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html"; fi
else
  fail "AWS CLI not found" "install AWS CLI v2: https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html"
fi

if [ "$have_aws" = 1 ]; then
  if aws amplifygen3 help >/dev/null 2>&1; then pass "aws amplifygen3 available"
  else fail "aws amplifygen3 not available" "update the AWS CLI to the latest version"; fi

  out=$(aws sts get-caller-identity --query Arn --output text 2>&1)
  if [ $? -eq 0 ]; then
    pass "AWS credentials work"
  elif printf '%s' "$out" | grep -q CERTIFICATE_VERIFY_FAILED; then
    fail "AWS CLI can't verify TLS certificates (antivirus HTTPS scanning?)" "exclude the aws executable from your antivirus's HTTPS scanning, then retry"
  else
    fail "AWS credentials missing or expired" "run: aws login"
  fi
fi

if command -v docker >/dev/null 2>&1; then
  if docker info >/dev/null 2>&1; then pass "Docker running"
  else fail "Docker installed but not running" "start Docker Desktop (or the Docker service)"; fi
else
  fail "Docker not found" "install Docker: https://docs.docker.com/get-docker/"
fi

# --- Repo files (WARN until the milestone that creates them)
[ -f amplify.jsonc ] && pass "amplify.jsonc present" || fail "amplify.jsonc missing" "run: aws amplifygen3 local init --type fullstack"
for f in migrations schemas/drill.schema.json data/tools.json data/drills; do
  if [ -e "$f" ] && [ -n "$(ls -A "$f" 2>/dev/null || echo file)" ]; then pass "$f present"
  else warn "$f not created yet" "added by a later milestone (see docs/BUILD_PLAN.md)"; fi
done
for line in 'local/' '.env*' '.amplify/' '.secrets/' 'amplify.local.json' '.venv/'; do
  if grep -qxF "$line" .gitignore 2>/dev/null; then :; else
    fail ".gitignore is missing '$line'" "add the line '$line' to .gitignore"; missing_ignore=1
  fi
done
[ -z "$missing_ignore" ] && pass ".gitignore project block present"

# --- Smoke test: every drill passes the schema and the safety rules
if [ ! -d node_modules ]; then warn "dependencies not installed; drill check skipped" "run: npm ci"
elif npm run --silent validate-drills >/dev/null 2>&1; then pass "drills valid (npm run validate-drills)"
else fail "a drill in data/drills/ fails validation" "run: npm run validate-drills   (it names the file and the rule)"; fi

# --- Settings
if [ -n "$BEDROCK_MODEL_ID" ]; then pass "BEDROCK_MODEL_ID set"
else warn "BEDROCK_MODEL_ID not set" "optional; the drafting job uses its documented default (docs/BUILD_PLAN.md)"; fi

# --- Network
if command -v curl >/dev/null 2>&1; then
  curl -fsS -o /dev/null --max-time 10 https://registry.npmjs.org/ && pass "npm registry reachable" \
    || fail "npm registry unreachable" "check your network or proxy"
  region=${AWS_REGION:-${AWS_DEFAULT_REGION:-$(aws configure get region 2>/dev/null)}}
  region=${region:-us-east-1}
  curl -sS -o /dev/null --max-time 10 "https://sts.$region.amazonaws.com/" && pass "AWS endpoint reachable ($region)" \
    || fail "AWS endpoint unreachable ($region)" "check your network, proxy or firewall"
else
  warn "curl not found; network checks skipped" "install curl"
fi

# --- Secret scan of the files git would publish
if command -v git >/dev/null 2>&1 && git rev-parse --git-dir >/dev/null 2>&1; then
  hits=$(git ls-files --cached --others --exclude-standard -z \
    | xargs -0 grep -IlE 'AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{36}|sk-[A-Za-z0-9]{32,}|xox[baprs]-[A-Za-z0-9-]{10,}' 2>/dev/null \
    | grep -v '^scripts/check-setup')
  emails=$(git ls-files --cached --others --exclude-standard -z \
    | xargs -0 grep -IhoE '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}' 2>/dev/null \
    | grep -viE '@(example\.(com|org|net)|users\.noreply\.github\.com|anthropic\.com)$|^noreply@|^git@github\.com$' | sort -u)
  if [ -n "$hits" ]; then fail "possible keys or tokens in: $(echo $hits)" "remove them and rotate the key"
  else pass "no keys or tokens in files git would publish"; fi
  if [ -n "$emails" ]; then warn "email addresses in published files: $(echo $emails)" "replace personal emails with placeholders"
  else pass "no personal email addresses in files git would publish"; fi
else
  warn "not a git repo; secret scan skipped" "run this from a clone of the repo"
fi

echo
echo "$fails failed, $warns warnings"
[ "$fails" -eq 0 ]
