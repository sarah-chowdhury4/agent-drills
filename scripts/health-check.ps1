# Checks a running AgentDrills: the site, its security headers, one Data API read, and that a guest
# can't read private data. Prints PASS / WARN / FAIL with a fix for each line.
#
#   .\scripts\health-check.ps1 [-SiteUrl URL] [-BackendUrl URL]
#
# Defaults: the local stack (http://localhost:3000 and the endpoint in amplify.local.json).
# For a deployed environment pass both URLs and set $env:AMPLIFY_BACKEND_PUBLISHABLE_KEY (the app's
# publishable key, the one the browser uses). A cold backend can take a minute to answer, so each
# request waits up to 90 seconds. Works in Windows PowerShell 5.1 and PowerShell 7.
param(
  [string]$SiteUrl = $(if ($env:SITE_URL) { $env:SITE_URL } else { 'http://localhost:3000' }),
  [string]$BackendUrl = $env:AMPLIFY_BACKEND_URL
)

Set-Location (Join-Path $PSScriptRoot '..')
$script:fails = 0
$script:warns = 0
function Write-Pass($msg) { Write-Output "PASS  $msg" }
function Write-Warn($msg, $fix) { Write-Output "WARN  $msg"; Write-Output "      fix: $fix"; $script:warns++ }
function Write-Fail($msg, $fix) { Write-Output "FAIL  $msg"; Write-Output "      fix: $fix"; $script:fails++ }

$SiteUrl = $SiteUrl.TrimEnd('/')
if (-not $BackendUrl -and (Test-Path 'amplify.local.json')) {
  $BackendUrl = (Get-Content 'amplify.local.json' -Raw | ConvertFrom-Json).local.endpoint
}
if ($BackendUrl) { $BackendUrl = $BackendUrl.TrimEnd('/') }
$key = $env:AMPLIFY_BACKEND_PUBLISHABLE_KEY
if (-not $key -and $BackendUrl -match '^http://(localhost|127\.0\.0\.1):') { $key = 'hpk_v1.local' }

# Returns @{ Code; Secs; Body; Headers }. Code 0 when nothing answered.
function Get-Page([string]$Url, [hashtable]$Headers = @{}) {
  $watch = [Diagnostics.Stopwatch]::StartNew()
  try {
    $r = Invoke-WebRequest -Uri $Url -Headers $Headers -UseBasicParsing -TimeoutSec 90 -MaximumRedirection 5
    return @{ Code = [int]$r.StatusCode; Secs = [math]::Round($watch.Elapsed.TotalSeconds, 2); Body = [string]$r.Content; Headers = $r.Headers }
  } catch {
    $code = 0
    if ($_.Exception.Response) { $code = [int]$_.Exception.Response.StatusCode }
    return @{ Code = $code; Secs = [math]::Round($watch.Elapsed.TotalSeconds, 2); Body = ''; Headers = @{} }
  }
}

# --- The site
$home_ = Get-Page "$SiteUrl/"
if ($home_.Code -eq 200 -and $home_.Body -match 'AgentDrills') {
  Write-Pass "home page answers ($SiteUrl/, $($home_.Secs)s)"
  $csp = $home_.Headers['Content-Security-Policy']
  if ($csp) { Write-Pass 'Content-Security-Policy header is set' }
  else { Write-Fail 'no Content-Security-Policy header' 'check headers() in next.config.ts and redeploy' }
  if ($home_.Headers['X-Frame-Options'] -or ($csp -match 'frame-ancestors')) { Write-Pass 'framing is blocked' }
  else { Write-Warn 'no X-Frame-Options or frame-ancestors header' 'check headers() in next.config.ts' }
} else {
  Write-Fail "home page did not answer (HTTP $($home_.Code))" 'is the site running? Local: aws amplifygen3 local run. Deployed: aws amplifygen3 deployment list'
}

$try = Get-Page "$SiteUrl/try"
if ($try.Code -eq 200) { Write-Pass "guest drill page answers (/try, $($try.Secs)s)" }
else { Write-Fail "/try did not answer (HTTP $($try.Code))" "check the latest deployment's logs: aws amplifygen3 logs" }

# --- The backend
if (-not $BackendUrl) {
  Write-Fail 'no backend URL' 'pass -BackendUrl or set $env:AMPLIFY_BACKEND_URL'
} elseif (-not $key) {
  Write-Fail "no publishable key for $BackendUrl" 'set $env:AMPLIFY_BACKEND_PUBLISHABLE_KEY to the app''s publishable key'
} else {
  $tools = Get-Page "$BackendUrl/rest/tools?select=slug&limit=1" @{ apikey = $key }
  if ($tools.Code -eq 200 -and $tools.Body -match '"slug"') {
    Write-Pass "Data API read works ($($tools.Secs)s)"
    if ($tools.Secs -gt 10) { Write-Warn "the backend took $($tools.Secs)s: it was probably asleep" 'run this again; if it stays slow, check: aws amplifygen3 backend get --env <env>' }
  } elseif ($tools.Code -eq 200) {
    Write-Fail 'Data API answered with no tools' 'seed the catalog: npm run seed'
  } elseif ($tools.Code -eq 401) {
    Write-Fail 'Data API refused the key (HTTP 401)' 'check $env:AMPLIFY_BACKEND_PUBLISHABLE_KEY matches this backend'
  } else {
    Write-Fail "Data API did not answer (HTTP $($tools.Code))" 'check the backend: aws amplifygen3 backend get --env <env>'
  }

  $private = Get-Page "$BackendUrl/rest/attempts?select=id&limit=1" @{ apikey = $key }
  if ($private.Code -eq 200 -and $private.Body -match '"id"') {
    Write-Fail 'a guest can read attempts' 'row level security is off or too open on public.attempts: check its migration'
  } else {
    Write-Pass "a guest can't read private data (attempts: HTTP $($private.Code))"
  }
}

Write-Output ''
if ($script:fails -gt 0) { Write-Output "$($script:fails) FAIL, $($script:warns) WARN"; exit 1 }
Write-Output "All checks passed ($($script:warns) WARN)."
