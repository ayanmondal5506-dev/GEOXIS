# Copyright (c) 2026 GEOXIS. Developed by Ayan Mondal. All rights reserved.
# Daily PostgreSQL + PostGIS backup script for Windows (PowerShell / Task Scheduler).

$ErrorActionPreference = "Stop"

$BackupDir = if ($env:BACKUP_DIR) { $env:BACKUP_DIR } else { ".\backups\postgres" }
$RetentionDays = if ($env:BACKUP_RETENTION_DAYS) { [int]$env:BACKUP_RETENTION_DAYS } else { 14 }
$DbName = if ($env:POSTGRES_DB) { $env:POSTGRES_DB } else { "geoxis" }
$DbUser = if ($env:POSTGRES_USER) { $env:POSTGRES_USER } else { "geoxis" }
$Timestamp = (Get-Date).ToUniversalTime().ToString("yyyyMMddTHHmmssZ")

New-Item -ItemType Directory -Force -Path $BackupDir | Out-Null
$OutFile = Join-Path $BackupDir "geoxis_$Timestamp.dump"

docker compose exec -T postgres pg_dump -U $DbUser -d $DbName -Fc | Set-Content -Path $OutFile -AsByteStream

Get-ChildItem -Path $BackupDir -Filter "geoxis_*.dump" |
  Where-Object { $_.LastWriteTimeUtc -lt (Get-Date).ToUniversalTime().AddDays(-$RetentionDays) } |
  Remove-Item -Force

Write-Host "Backup completed: $OutFile"
