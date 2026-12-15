# Checks this machine and repo can build, run and deploy AgentDrills.
# Prints PASS / WARN / FAIL with a fix for each line. Run from anywhere: .\scripts\check-setup.ps1

Set-Location (Join-Path $PSScriptRoot '..')
$script:fails = 0
$script:warns = 0

function Pass($msg) { Write-Host "PASS  $msg" }
function Warn($msg, $fix) { Write-Host "WARN  $msg`n      fix: $fix"; $script:warns++ }
function Fail($msg, $fix) { Write-Host "FAIL  $msg`n      fix: $fix"; $script:fails++ }
function Test-Tool($name) { [bool](Get-Command $name -ErrorAction SilentlyContinue) }

# --- Tools
if (Test-Tool node) {
    $v = (node -v).TrimStart('v')
    if ([version]$v -ge [version]'22.12.0') { Pass "Node.js $v" }
    else { Fail "Node.js $v is older than 22.12" 'install Node.js 22.12 or later from https://nodejs.org/' }
} else { Fail 'Node.js not found' 'install Node.js 22.12 or later from https://nodejs.org/' }

if (Test-Tool npm) {
    $v = npm -v
    if ([version]$v -ge [version]'10.0.0') { Pass "npm $v" }
    else { Fail "npm $v is older than 10" 'run: npm install -g npm@10' }
} else { Fail 'npm not found' 'npm comes with Node.js; reinstall Node.js' }

$haveAws = $false
if (Test-Tool aws) {
    $v = if ((aws --version 2>&1 | Out-String) -match 'aws-cli/([0-9.]+)') { $Matches[1] } else { '0.0.0' }
    if ([version]$v -ge [version]'2.43.0') { Pass "AWS CLI $v"; $haveAws = $true }
    else { Fail "AWS CLI $v is older than 2.43.0" 'update: https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html' }
} else { Fail 'AWS CLI not found' 'install AWS CLI v2: https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html' }

if ($haveAws) {
    aws amplifygen3 help *> $null
    if ($LASTEXITCODE -eq 0) { Pass 'aws amplifygen3 available' }
    else { Fail 'aws amplifygen3 not available' 'update the AWS CLI to the latest version' }

    $out = aws sts get-caller-identity --query Arn --output text 2>&1 | Out-String
    if ($LASTEXITCODE -eq 0) { Pass 'AWS credentials work' }
    elseif ($out -match 'CERTIFICATE_VERIFY_FAILED') {
        Fail "AWS CLI can't verify TLS certificates (antivirus HTTPS scanning?)" 'exclude the aws executable from your antivirus''s HTTPS scanning, then retry'
    } else { Fail 'AWS credentials missing or expired' 'run: aws login' }
}

if (Test-Tool docker) {
    docker info *> $null
    if ($LASTEXITCODE -eq 0) { Pass 'Docker running' }
    else { Fail 'Docker installed but not running' 'start Docker Desktop' }
} else { Fail 'Docker not found' 'install Docker: https://docs.docker.com/get-docker/' }

# --- Repo files (WARN until the milestone that creates them)
if (Test-Path amplify.jsonc) { Pass 'amplify.jsonc present' }
else { Fail 'amplify.jsonc missing' 'run: aws amplifygen3 local init --type fullstack' }
foreach ($f in 'migrations', 'schemas/drill.schema.json', 'data/tools.json', 'data/drills') {
    $ok = (Test-Path $f) -and (-not (Test-Path $f -PathType Container) -or (Get-ChildItem $f -Force | Select-Object -First 1))
    if ($ok) { Pass "$f present" } else { Warn "$f not created yet" 'added by a later milestone (see docs/BUILD_PLAN.md)' }
}
$ignore = if (Test-Path .gitignore) { Get-Content .gitignore } else { @() }
$missing = @('local/', '.env*', '.amplify/', '.secrets/', 'amplify.local.json', '.venv/') | Where-Object { $ignore -notcontains $_ }
if ($missing) { foreach ($m in $missing) { Fail ".gitignore is missing '$m'" "add the line '$m' to .gitignore" } }
else { Pass '.gitignore project block present' }

# --- Smoke test: every drill passes the schema and the safety rules
if (-not (Test-Path node_modules)) { Warn 'dependencies not installed; drill check skipped' 'run: npm ci' }
else {
    npm run --silent validate-drills *> $null
    if ($LASTEXITCODE -eq 0) { Pass 'drills valid (npm run validate-drills)' }
    else { Fail 'a drill in data/drills/ fails validation' 'run: npm run validate-drills   (it names the file and the rule)' }
}

# --- Settings
if ($env:BEDROCK_MODEL_ID) { Pass 'BEDROCK_MODEL_ID set' }
else { Warn 'BEDROCK_MODEL_ID not set' 'optional; the drafting job uses its documented default (docs/BUILD_PLAN.md)' }

# --- Network
try { Invoke-WebRequest https://registry.npmjs.org/ -UseBasicParsing -TimeoutSec 10 | Out-Null; Pass 'npm registry reachable' }
catch { Fail 'npm registry unreachable' 'check your network or proxy' }
$region = $env:AWS_REGION, $env:AWS_DEFAULT_REGION | Where-Object { $_ } | Select-Object -First 1
if (-not $region -and $haveAws) { $region = aws configure get region 2>$null }
if (-not $region) { $region = 'us-east-1' }
try { Invoke-WebRequest "https://sts.$region.amazonaws.com/" -UseBasicParsing -TimeoutSec 10 | Out-Null; Pass "AWS endpoint reachable ($region)" }
catch {
    if ($_.Exception.Response) { Pass "AWS endpoint reachable ($region)" }
    else { Fail "AWS endpoint unreachable ($region)" 'check your network, proxy or firewall' }
}

# --- Secret scan of the files git would publish
if ((Test-Tool git) -and (git rev-parse --git-dir 2>$null)) {
    $files = git ls-files --cached --others --exclude-standard | Where-Object { (Test-Path $_ -PathType Leaf) -and $_ -notlike 'scripts/check-setup*' }
    $keyPattern = 'AKIA[0-9A-Z]{16}|ASIA[0-9A-Z]{16}|-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{36}|sk-[A-Za-z0-9]{32,}|xox[baprs]-[A-Za-z0-9-]{10,}'
    $hits = $files | Select-String -Pattern $keyPattern -CaseSensitive -List | ForEach-Object { $_.Path } | Sort-Object -Unique
    if ($hits) { Fail "possible keys or tokens in: $($hits -join ', ')" 'remove them and rotate the key' }
    else { Pass 'no keys or tokens in files git would publish' }
    $emails = $files | Select-String -Pattern '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}' -AllMatches |
        ForEach-Object { $_.Matches.Value } |
        Where-Object { $_ -notmatch '@(example\.(com|org|net)|users\.noreply\.github\.com|anthropic\.com)$|^noreply@|^git@github\.com$' } |
        Sort-Object -Unique
    if ($emails) { Warn "email addresses in published files: $($emails -join ', ')" 'replace personal emails with placeholders' }
    else { Pass 'no personal email addresses in files git would publish' }
} else { Warn 'not a git repo; secret scan skipped' 'run this from a clone of the repo' }

Write-Host ''
Write-Host "$script:fails failed, $script:warns warnings"
if ($script:fails -gt 0) { exit 1 }
