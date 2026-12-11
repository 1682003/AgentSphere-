param(
    [string]$OutputDirectory = ".\evidence\assessment-15"
)

$ErrorActionPreference = "Stop"

New-Item -ItemType Directory -Force $OutputDirectory | Out-Null

$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$report = Join-Path $OutputDirectory "incident-evidence-$timestamp.txt"

Start-Transcript -Path $report -Force | Out-Null

try {
    Write-Host "UTC: $((Get-Date).ToUniversalTime().ToString('o'))"

    Write-Host "`n===== GIT REVISION ====="
    git log -1 --oneline

    Write-Host "`n===== DOCKER CONTAINERS ====="
    docker ps --format "table {{.Names}}\t{{.Status}}\t{{.Ports}}"

    Write-Host "`n===== APPLICATION ENDPOINTS ====="

    $urls = @(
        "http://localhost:14401/api/v1/health",
        "http://localhost:14401/openapi.json",
        "http://localhost:14401/docs/",
        "http://localhost:13300/"
    )

    foreach ($url in $urls) {
        try {
            $response = Invoke-WebRequest -Uri $url -UseBasicParsing -TimeoutSec 10
            Write-Host "PASS $url HTTP $($response.StatusCode)"
        }
        catch {
            Write-Host "FAIL $url"
        }
    }

    Write-Host "`n===== CONTAINER HEALTH ====="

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
            $health = docker inspect $container --format '{{if .State.Health}}{{.State.Health.Status}}{{else}}not-configured{{end}}'

            Write-Host "$container : $state / $health"
        }
        catch {
            Write-Host "$container : unavailable"
        }
    }
}
finally {
    Stop-Transcript | Out-Null
}

Write-Host "Evidence saved: $report" -ForegroundColor Green
