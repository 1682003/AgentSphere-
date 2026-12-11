param(
    [Parameter(Mandatory = $true)]
    [string]$BackupFile,

    [string]$RestoreDatabase = "agentsphere_restore_check"
)

$ErrorActionPreference = "Stop"

Set-Location (Join-Path $PSScriptRoot "../..")

$container = "agentsphere-postgres"
$containerFile = "/tmp/agentsphere-restore-check.dump"

if (-not (Test-Path $BackupFile)) {
    throw "Backup file not found: $BackupFile"
}

if ($RestoreDatabase -notmatch '^agentsphere_restore_[a-zA-Z0-9_]+$') {
    throw "Invalid restore database name."
}

$BackupFile = (Resolve-Path $BackupFile).Path

$hashFile = "$BackupFile.sha256"

if (-not (Test-Path $hashFile)) {
    throw "SHA256 checksum file is missing."
}

$expectedHash = ((Get-Content $hashFile -Raw).Trim() -split '\s+')[0]
$actualHash = (Get-FileHash $BackupFile -Algorithm SHA256).Hash

if ($expectedHash -ne $actualHash) {
    throw "Backup checksum verification failed."
}

Write-Host "Backup checksum verified." -ForegroundColor Green

$running = docker inspect --format '{{.State.Running}}' $container

if ($LASTEXITCODE -ne 0 -or $running -ne "true") {
    throw "PostgreSQL container is not running."
}

$existing = docker exec $container psql -U agentsphere -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname = '$RestoreDatabase';"

if ($LASTEXITCODE -ne 0) {
    throw "Could not inspect restore database."
}

if ($existing -eq "1") {
    throw "Restore database already exists. Choose another name."
}

docker cp $BackupFile "${container}:$containerFile"

if ($LASTEXITCODE -ne 0) {
    throw "Could not copy backup into PostgreSQL container."
}

try {
    Write-Host "`n===== ARCHIVE VALIDATION =====" -ForegroundColor Cyan

    docker exec $container pg_restore --list $containerFile | Out-Null

    if ($LASTEXITCODE -ne 0) {
        throw "Backup archive validation failed."
    }

    Write-Host "Backup archive is valid." -ForegroundColor Green

    Write-Host "`n===== SOURCE DATABASE INSPECTION =====" -ForegroundColor Cyan

    $sourceTables = @(
        docker exec $container psql -U agentsphere -d agentsphere -Atc "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;"
    )

    if ($LASTEXITCODE -ne 0) {
        throw "Could not inspect source tables."
    }

    Write-Host "Source tables: $($sourceTables.Count)"

    Write-Host "`n===== CREATE ISOLATED RESTORE DATABASE =====" -ForegroundColor Cyan

    docker exec $container createdb -U agentsphere $RestoreDatabase

    if ($LASTEXITCODE -ne 0) {
        throw "Could not create isolated restore database."
    }

    Write-Host "`n===== RESTORE BACKUP =====" -ForegroundColor Cyan

    docker exec $container pg_restore -U agentsphere -d $RestoreDatabase --no-owner --no-privileges $containerFile

    if ($LASTEXITCODE -ne 0) {
        throw "pg_restore failed."
    }

    Write-Host "`n===== RESTORED DATABASE INSPECTION =====" -ForegroundColor Cyan

    $restoredTables = @(
        docker exec $container psql -U agentsphere -d $RestoreDatabase -Atc "SELECT tablename FROM pg_tables WHERE schemaname = 'public' ORDER BY tablename;"
    )

    if ($LASTEXITCODE -ne 0) {
        throw "Could not inspect restored tables."
    }

    $sourceCount = $sourceTables.Count
    $restoredCount = $restoredTables.Count

    Write-Host "Source tables:   $sourceCount"
    Write-Host "Restored tables: $restoredCount"

    $differences = @(
        Compare-Object -ReferenceObject $sourceTables -DifferenceObject $restoredTables
    )

    if ($sourceCount -eq 0) {
        throw "Source database contains no public tables."
    }

    if ($sourceCount -ne $restoredCount -or $differences.Count -gt 0) {
        Write-Host "Table differences:" -ForegroundColor Red
        $differences | Format-Table
        throw "Restore verification failed."
    }

    Write-Host "`nRESTORE VERIFICATION PASSED." -ForegroundColor Green
    Write-Host "Verified table count: $restoredCount"
    Write-Host "Restore database: $RestoreDatabase"
    Write-Host "Original database was not modified."
}
finally {
    docker exec $container rm -f $containerFile | Out-Null
}
