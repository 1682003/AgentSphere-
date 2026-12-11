$ErrorActionPreference = "Stop"

Set-Location (Join-Path $PSScriptRoot "../..")

$container = "agentsphere-postgres"
$timestamp = Get-Date -Format "yyyyMMdd-HHmmss"
$containerFile = "/tmp/agentsphere-$timestamp.dump"

New-Item -ItemType Directory -Force ".\backups" | Out-Null

$backupFile = Join-Path (Get-Location) "backups\agentsphere-$timestamp.dump"

$running = docker inspect --format '{{.State.Running}}' $container 2>$null

if ($LASTEXITCODE -ne 0 -or $running -ne "true") {
    throw "PostgreSQL container is not running."
}

Write-Host "Creating PostgreSQL custom-format backup..." -ForegroundColor Cyan

docker exec $container sh -c "pg_dump -U `"`$POSTGRES_USER`" -d `"`$POSTGRES_DB`" -Fc -f '$containerFile'"

if ($LASTEXITCODE -ne 0) {
    throw "pg_dump failed."
}

try {
    docker cp "${container}:$containerFile" $backupFile

    if ($LASTEXITCODE -ne 0) {
        throw "Could not copy backup to host."
    }

    $file = Get-Item $backupFile

    if ($file.Length -lt 100) {
        throw "Backup file is unexpectedly small."
    }

    $hash = Get-FileHash $backupFile -Algorithm SHA256

    $hashFile = "$backupFile.sha256"
    "$($hash.Hash)  $($file.Name)" |
        Set-Content $hashFile -Encoding ascii

    Write-Host "`nBACKUP SUCCESSFUL" -ForegroundColor Green
    $file | Select-Object FullName, Length, LastWriteTime
    $hash | Select-Object Algorithm, Hash
}
finally {
    docker exec $container rm -f $containerFile | Out-Null
}
