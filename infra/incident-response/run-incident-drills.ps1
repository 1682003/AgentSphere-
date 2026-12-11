$ErrorActionPreference = "Stop"

$evidence = ".\evidence\assessment-15"

New-Item -ItemType Directory -Force $evidence | Out-Null

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$transcript = Join-Path $evidence "incident-drill-$timestamp.txt"

Start-Transcript -Path $transcript -Force | Out-Null

try {
    Write-Host "`n1. API tests"

    npm test

    if ($LASTEXITCODE -ne 0) {
        throw "API tests failed."
    }

    Write-Host "`n2. Typechecks"

    npm run typecheck

    if ($LASTEXITCODE -ne 0) {
        throw "Typechecks failed."
    }

    Write-Host "`n3. API build"

    npm run build --workspace=@agentsphere/api

    if ($LASTEXITCODE -ne 0) {
        throw "API build failed."
    }

    Write-Host "`n4. Local health checks"

    & .\infra\scripts\health-check.ps1

    if ($LASTEXITCODE -ne 0) {
        throw "Health checks failed."
    }

    Write-Host "`n5. Environment evidence"

    & .\infra\incident-response\collect-evidence.ps1

    if ($LASTEXITCODE -ne 0) {
        throw "Evidence collection failed."
    }

    Write-Host "`nALL AUTOMATED CHECKS PASSED." -ForegroundColor Green
}
finally {
    Stop-Transcript | Out-Null
}

Write-Host "Transcript: $transcript"
