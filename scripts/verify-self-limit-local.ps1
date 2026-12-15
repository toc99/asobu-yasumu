# Run only from a newly cloned, detached, dedicated validation checkout.
# No release, deploy, SSH, GitHub workflow, or shared CI changes.
[CmdletBinding()]
param([Parameter(Mandatory=$true)][ValidatePattern('^[a-f0-9]{40}$')][string]$ExpectedCommit)
$ErrorActionPreference = 'Stop'
function Invoke-Checked {
    param([string]$Exe, [string[]]$CommandArgs)
    & $Exe @CommandArgs
    if ($LASTEXITCODE -ne 0) { throw "$Exe failed (exit $LASTEXITCODE)" }
}
$root = (& git rev-parse --show-toplevel)
if ($LASTEXITCODE -ne 0 -or -not $root) { throw 'Not a Git checkout' }
Set-Location -LiteralPath $root
$head = (& git rev-parse HEAD).Trim()
if ($LASTEXITCODE -ne 0 -or $head -ne $ExpectedCommit) { throw 'Commit mismatch' }
$ref = & git rev-parse --abbrev-ref HEAD
if ($LASTEXITCODE -ne 0 -or $ref -ne 'HEAD') { throw 'Detached HEAD required' }
$dirty = & git status --porcelain
if ($LASTEXITCODE -ne 0 -or $dirty) { throw 'Clean dedicated checkout required' }
if ((Split-Path -Leaf $root) -notlike 'asobu-v340-verify-*') { throw 'Use a dedicated asobu-v340-verify-* directory' }
$node = (& node --version).Trim()
if ($LASTEXITCODE -ne 0 -or $node -notmatch '^v24\.(\d+)\.\d+$' -or [int]$Matches[1] -lt 12) { throw "Node 24.12+ (24.x) required: $node" }
# cmd redirects Java's version output before Windows PowerShell handles stderr.
$java = & cmd.exe /d /c 'java -version 2>&1'
if ($LASTEXITCODE -ne 0 -or ($java -join ' ') -notmatch '(?:openjdk|java) version "21(?:[."]|$)') { throw 'Java 21 required' }
# Do not silently attach to an existing emulator, including a different project.
foreach ($port in @(8080,4400,4500,9150)) {
    if (Get-NetTCPConnection -LocalPort $port -State Listen -ErrorAction SilentlyContinue) { throw "Local port $port is already in use" }
}
foreach ($name in @('FIRESTORE_EMULATOR_HOST','FIREBASE_EMULATOR_HUB','FIREBASE_AUTH_EMULATOR_HOST','FIREBASE_CONFIG','GOOGLE_CLOUD_PROJECT','GCLOUD_PROJECT','GOOGLE_APPLICATION_CREDENTIALS','FIREBASE_TOKEN')) {
    if (Test-Path "Env:$name") { throw "Existing environment variable $name must not be inherited; use a clean PowerShell session" }
}
Write-Host '===== ISOLATED VALIDATION ====='
Write-Host "COMMIT: $head"
Write-Host "NODE: $node"
Write-Host ($java -join ' ')
Invoke-Checked -Exe 'npm.cmd' -CommandArgs @('ci','--no-audit','--no-fund')
Write-Host '===== NODE TESTS ====='
Invoke-Checked -Exe 'npm.cmd' -CommandArgs @('test')
Write-Host '===== DEMO FIRESTORE RULES ====='
Invoke-Checked -Exe 'npm.cmd' -CommandArgs @('run','test:rules')
Write-Host '===== STATIC PAGES PACKAGE ====='
Invoke-Checked -Exe 'node' -CommandArgs @('scripts/package-pages.mjs',(Join-Path $root '.verify-pages'))
Write-Host '===== ISOLATED VALIDATION PASSED ====='
Write-Host "COMMIT: $head"
Write-Host 'No deployment performed. Linux playback/TTS, CI and real device checks are still required.'
