<#
.SYNOPSIS
    Starts the local Aurora FX Docker Compose stack injecting DPAPI secrets at runtime only.
.DESCRIPTION
    Reads encrypted PSCredential XML files from %LOCALAPPDATA%\AuroraFX\Secrets\ using Import-Clixml,
    validates that each key is well-formed (no control chars, length >= 8), preserves the existing
    PostgreSQL container password/volume, passes provider secrets solely in process environment
    memory to docker compose, and clears all sensitive environment variables in finally.
#>
[CmdletBinding()]
param(
    [switch]$Build,
    [switch]$Scale
)

$ErrorActionPreference = "Stop"

function Read-ValidatedDpapiSecret {
    param([string]$Name)
    $path = Join-Path (Join-Path $env:LOCALAPPDATA "AuroraFX\Secrets") "$Name.xml"
    if (-not (Test-Path $path)) { return $null }
    try {
        $cred = Import-Clixml -Path $path
        $raw = if ($cred -is [System.Management.Automation.PSCredential]) {
            $cred.GetNetworkCredential().Password
        } else {
            $null
        }
        if ([string]::IsNullOrWhiteSpace($raw)) { return $null }
        $trimmed = $raw.Trim()
        if ($trimmed.Length -lt 8) {
            Write-Warning "Secret '$Name' is too short (< 8 chars) and will be skipped. Re-save with scripts/Save-AuroraSecret.ps1."
            return $null
        }
        foreach ($ch in $trimmed.ToCharArray()) {
            if ([char]::IsControl($ch)) {
                Write-Warning "Secret '$Name' contains control characters and will be skipped. Re-save with scripts/Save-AuroraSecret.ps1."
                return $null
            }
        }
        return $trimmed
    } catch {
        Write-Warning "Could not decrypt DPAPI secret '$Name': $($_.Exception.Message)"
        return $null
    }
}

$sensitiveVars = @(
    "AURORA_DB_PASSWORD",
    "PGPASSWORD",
    "AURORA_COINGECKO_ENABLED",
    "AURORA_COINGECKO_API_KEY",
    "AURORA_EIA_ENABLED",
    "AURORA_EIA_API_KEY",
    "AURORA_BLS_ENABLED",
    "AURORA_BLS_API_KEY",
    "AURORA_BEA_ENABLED",
    "AURORA_BEA_API_KEY"
)

try {
    # Load PostgreSQL password consistently: explicit env -> DPAPI Postgres.xml -> existing running container
    if (-not $env:AURORA_DB_PASSWORD) {
        $dpapiPg = Read-ValidatedDpapiSecret "Postgres"
        if ($dpapiPg) {
            $env:AURORA_DB_PASSWORD = $dpapiPg
        } else {
            $pgEnv = docker inspect aurora-fx-postgres-1 --format "{{range .Config.Env}}{{println .}}{{end}}" 2>$null
            $pwLine = $pgEnv | Where-Object { $_ -like "POSTGRES_PASSWORD=*" } | Select-Object -First 1
            if ($pwLine) {
                $env:AURORA_DB_PASSWORD = $pwLine.Substring("POSTGRES_PASSWORD=".Length)
            } else {
                throw "AURORA_DB_PASSWORD is not set, Postgres.xml DPAPI secret not found, and existing aurora-fx-postgres-1 container was not found."
            }
        }
    }

    # Verify TCP password authentication only when the existing PostgreSQL container is already running and ready.
    $pgRunning = docker inspect aurora-fx-postgres-1 --format "{{.State.Running}}" 2>$null
    $pgIp = docker inspect aurora-fx-postgres-1 --format "{{range .NetworkSettings.Networks}}{{.IPAddress}}{{end}}" 2>$null
    if ($pgRunning -eq "true" -and -not [string]::IsNullOrWhiteSpace($pgIp)) {
        docker exec aurora-fx-postgres-1 pg_isready -U aurora -d aurora_fx *> $null
        if ($LASTEXITCODE -eq 0) {
            $env:PGPASSWORD = $env:AURORA_DB_PASSWORD
            try {
                $authCheck = docker exec -e PGPASSWORD aurora-fx-postgres-1 psql -h $pgIp -U aurora -d aurora_fx -tAc "SELECT 1;" 2>$null
            } finally {
                Remove-Item "Env:PGPASSWORD" -ErrorAction SilentlyContinue
            }
            if (-not $authCheck -or $authCheck.Trim() -ne "1") {
                throw "PostgreSQL TCP authentication failed for user 'aurora' against existing volume aurora_postgres_data. Ensure Postgres.xml DPAPI secret matches the initialized volume."
            }
        } else {
            Write-Host "PostgreSQL container is running but not ready yet; skipping pre-start TCP auth check." -ForegroundColor Yellow
        }
    } else {
        Write-Host "PostgreSQL container is not currently running; skipping pre-start TCP auth check." -ForegroundColor Yellow
    }

    $cg = Read-ValidatedDpapiSecret "CoinGecko"
    if ($cg) { $env:AURORA_COINGECKO_ENABLED = "true"; $env:AURORA_COINGECKO_API_KEY = $cg } else { $env:AURORA_COINGECKO_ENABLED = "false" }

    $eia = Read-ValidatedDpapiSecret "EIA"
    if ($eia) { $env:AURORA_EIA_ENABLED = "true"; $env:AURORA_EIA_API_KEY = $eia } else { $env:AURORA_EIA_ENABLED = "false" }

    $bls = Read-ValidatedDpapiSecret "BLS"
    if ($bls) { $env:AURORA_BLS_ENABLED = "true"; $env:AURORA_BLS_API_KEY = $bls } else { $env:AURORA_BLS_ENABLED = "false" }

    $bea = Read-ValidatedDpapiSecret "BEA"
    if ($bea) { $env:AURORA_BEA_ENABLED = "true"; $env:AURORA_BEA_API_KEY = $bea } else { $env:AURORA_BEA_ENABLED = "false" }

    Write-Host "Aurora FX local provider activation: CoinGeckoCredentialLoaded=$($env:AURORA_COINGECKO_ENABLED) CoinGeckoPublicApi=LicenseRestricted EIA=$($env:AURORA_EIA_ENABLED) BLS=$($env:AURORA_BLS_ENABLED) BEA=$($env:AURORA_BEA_ENABLED)" -ForegroundColor Cyan

    $argsList = @("compose", "-p", "aurora-fx", "-f", "compose.yaml")
    if ($Scale) { $argsList += @("-f", "compose.scale.yaml") }
    $argsList += @("up", "-d")
    if ($Build) { $argsList += "--build" }
    & docker @argsList
    if ($LASTEXITCODE -ne 0) { exit $LASTEXITCODE }

    $psArgs = @("compose", "-p", "aurora-fx", "-f", "compose.yaml")
    if ($Scale) { $psArgs += @("-f", "compose.scale.yaml") }
    $psArgs += "ps"
    & docker @psArgs
} finally {
    foreach ($varName in $sensitiveVars) {
        Remove-Item "Env:$varName" -ErrorAction SilentlyContinue
    }
}
