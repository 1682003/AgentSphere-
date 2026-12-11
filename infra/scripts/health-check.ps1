$ErrorActionPreference = "Stop"

$failures = @()

function Test-HttpEndpoint {
    param(
        [string]$Name,
        [string]$Url
    )

    try {
        $response = Invoke-WebRequest -Uri $Url -UseBasicParsing -TimeoutSec 10

        if ($response.StatusCode -ne 200) {
            throw "Unexpected HTTP status: $($response.StatusCode)"
        }

        Write-Host "[PASS] $Name : HTTP $($response.StatusCode)" -ForegroundColor Green
    }
    catch {
        $script:failures += "$Name : $($_.Exception.Message)"
        Write-Host "[FAIL] $Name" -ForegroundColor Red
    }
}

Write-Host "`n===== AGENTSPHERE LOCAL HEALTH CHECK =====" -ForegroundColor Cyan

Test-HttpEndpoint "API health" "http://localhost:14401/api/v1/health"
Test-HttpEndpoint "API OpenAPI" "http://localhost:14401/openapi.json"
Test-HttpEndpoint "Swagger UI" "http://localhost:14401/docs/"
Test-HttpEndpoint "Frontend" "http://localhost:13300/"

$containers = @(
    "agentsphere-api",
    "agentsphere-web",
    "agentsphere-worker",
    "agentsphere-postgres",
    "agentsphere-redis",
    "agentsphere-qdrant",
    "agentsphere-inference"
)

foreach ($container in $containers) {
    try {
        $state = docker inspect $container --format '{{.State.Status}}'
        $health = docker inspect $container --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}no-healthcheck{{end}}'

        if ($LASTEXITCODE -ne 0 -or $state -ne "running") {
            throw "Container is not running."
        }

        if ($health -eq "unhealthy") {
            throw "Container health is unhealthy."
        }

        Write-Host "[PASS] $container : $state / $health" -ForegroundColor Green
    }
    catch {
        $script:failures += "$container : $($_.Exception.Message)"
        Write-Host "[FAIL] $container" -ForegroundColor Red
    }
}

if ($failures.Count -gt 0) {
    Write-Host "`nHEALTH CHECK FAILURES:" -ForegroundColor Red
    $failures
    exit 1
}

Write-Host "`nALL LOCAL HEALTH CHECKS PASSED." -ForegroundColor Green
