param(
    [Parameter(Mandatory = $true)]
    [string]$DatabaseName
)

$ErrorActionPreference = "Stop"

if ($DatabaseName -notmatch '^agentsphere_restore_[a-zA-Z0-9_]+$') {
    throw "Refusing cleanup. Database name must begin with agentsphere_restore_."
}

Write-Host "Target database: $DatabaseName" -ForegroundColor Yellow

$confirmation = Read-Host "Type DELETE to remove this isolated restore-test database"

if ($confirmation -cne "DELETE") {
    Write-Host "Cleanup cancelled."
    exit 0
}

docker exec agentsphere-postgres sh -c "dropdb -U `"`$POSTGRES_USER`" '$DatabaseName'"

if ($LASTEXITCODE -ne 0) {
    throw "Could not remove restore-test database."
}

Write-Host "Restore-test database removed." -ForegroundColor Green
